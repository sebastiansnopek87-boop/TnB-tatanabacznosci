-- Rozszerzenie Systemu A (library_orders) o pozycje zamówienia, faktury i wysyłkę fizyczną.
-- Utrzymuje zgodność wsteczną: istniejące zamówienia pojedyncze (item_id NOT NULL) pozostają nienaruszone.

-- 1. Pozycje zamówienia (cyfrowe i fizyczne)
CREATE TABLE IF NOT EXISTS public.library_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.library_orders(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.library_items(id) ON DELETE SET NULL,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('digital','physical')),
  qty integer NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_price integer NOT NULL CHECK (unit_price >= 0), -- grosze
  vat_rate text NOT NULL DEFAULT '23',
  digital_delivery_state text NOT NULL DEFAULT 'pending',
  shipping_tracking_no text,
  shipping_carrier text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS library_order_lines_order_idx ON public.library_order_lines(order_id);
CREATE INDEX IF NOT EXISTS library_order_lines_item_idx ON public.library_order_lines(item_id) WHERE item_id IS NOT NULL;

ALTER TABLE public.library_order_lines ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.library_order_lines TO authenticated;
GRANT ALL ON public.library_order_lines TO service_role;
CREATE POLICY "Users read own order lines" ON public.library_order_lines FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM library_orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
CREATE POLICY "Admins read order lines" ON public.library_order_lines FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM library_orders o WHERE o.id = order_id AND public.has_role(auth.uid(), 'admin')));

-- 2. Rozszerzenie library_orders o wysyłkę i dane nabywcy do faktury
ALTER TABLE public.library_orders ALTER COLUMN item_id DROP NOT NULL;
ALTER TABLE public.library_orders
  ADD COLUMN IF NOT EXISTS shipping_address jsonb,
  ADD COLUMN IF NOT EXISTS billing_kind text NOT NULL DEFAULT 'consumer' CHECK (billing_kind IN ('consumer','company','receipt')),
  ADD COLUMN IF NOT EXISTS buyer_nip text,
  ADD COLUMN IF NOT EXISTS billing_name text,
  ADD COLUMN IF NOT EXISTS billing_address text,
  ADD COLUMN IF NOT EXISTS delivery_method_id text,
  ADD COLUMN IF NOT EXISTS delivery_fee integer NOT NULL DEFAULT 0;

-- 3. Trwałe faktury z numeracją INV-YYYY/NNNN
CREATE SEQUENCE IF NOT EXISTS public.library_invoice_number_seq;

CREATE TABLE IF NOT EXISTS public.library_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.library_orders(id) ON DELETE CASCADE,
  invoice_number text NOT NULL UNIQUE,
  issue_date timestamptz NOT NULL DEFAULT now(),
  seller jsonb NOT NULL,
  buyer jsonb NOT NULL,
  lines jsonb NOT NULL,
  total_gross integer NOT NULL CHECK (total_gross >= 0),
  total_net integer NOT NULL CHECK (total_net >= 0),
  total_vat integer NOT NULL CHECK (total_vat >= 0),
  pdf_base64 text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS library_invoices_order_idx ON public.library_invoices(order_id);

ALTER TABLE public.library_invoices ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.library_invoices TO authenticated;
GRANT ALL ON public.library_invoices TO service_role;
CREATE POLICY "Users read own invoices" ON public.library_invoices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM library_orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
CREATE POLICY "Admins read invoices" ON public.library_invoices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM library_orders o WHERE o.id = order_id AND public.has_role(auth.uid(), 'admin')));

-- Funkcja generująca kolejny numer faktury INV-YYYY/NNNN
CREATE OR REPLACE FUNCTION public.next_invoice_number()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT 'INV-' || to_char(now(), 'YYYY') || '/' || lpad(nextval('public.library_invoice_number_seq')::text, 4, '0');
$$;
REVOKE ALL ON FUNCTION public.next_invoice_number() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_invoice_number() TO service_role;

-- 4. Rozszerzenie outbox o zdarzenia order_created, order_admin_new, order_invoice i order_shipped
ALTER TABLE public.library_delivery_outbox DROP CONSTRAINT IF EXISTS library_delivery_outbox_event_key_check;
ALTER TABLE public.library_delivery_outbox
  ADD CONSTRAINT library_delivery_outbox_event_key_check
  CHECK (event_key IN ('order_created','order_admin_new','order_paid','order_access_delivered','order_guest_access','order_invoice','order_shipped'));

-- 5. Trigger: po płatności kolejkuj order_paid, dostawę cyfrową (tylko jeśli są pozycje cyfrowe),
--    order_invoice oraz order_shipped (tylko jeśli są pozycje fizyczne).
--    order_shipped tworzy zlecenie InPost; powiadomienie e-mail jest wysyłane dopiero po utworzeniu przesyłki.
CREATE OR REPLACE FUNCTION public.enqueue_paid_order_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE has_digital boolean; has_physical boolean;
BEGIN
  IF NEW.paid_at IS NOT NULL AND OLD.paid_at IS NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.library_order_lines WHERE order_id = NEW.id AND kind = 'digital') INTO has_digital;
    SELECT EXISTS (SELECT 1 FROM public.library_order_lines WHERE order_id = NEW.id AND kind = 'physical') INTO has_physical;
    -- Dla zamówień bez pozycji (stare zamówienia pojedyncze) traktuj jako cyfrowe
    IF NOT has_digital AND NOT has_physical THEN has_digital := true; END IF;
    INSERT INTO public.library_delivery_outbox (order_id, event_key)
    VALUES
      (NEW.id, 'order_paid'),
      (NEW.id, CASE WHEN has_digital THEN (CASE WHEN NEW.user_id IS NULL THEN 'order_guest_access' ELSE 'order_access_delivered' END) END),
      (NEW.id, 'order_invoice'),
      (NEW.id, CASE WHEN has_physical THEN 'order_shipped' END)
    ON CONFLICT (order_id, event_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- 6. Rozszerzenie library_can_read: sprawdza również pozycje w library_order_lines
CREATE OR REPLACE FUNCTION public.library_can_read(_item uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM library_items i WHERE i.id = _item AND (
    public.has_role(auth.uid(), 'admin') OR (i.status = 'published' AND (
      i.access = 'public'
      OR (i.access = 'members' AND auth.uid() IS NOT NULL)
      OR (i.access = 'premium' AND auth.uid() IS NOT NULL AND (
        EXISTS (SELECT 1 FROM library_orders o WHERE o.item_id = i.id AND o.user_id = auth.uid() AND o.status = 'paid')
        OR EXISTS (SELECT 1 FROM library_order_lines l JOIN library_orders o ON o.id = l.order_id WHERE l.item_id = i.id AND o.user_id = auth.uid() AND o.status = 'paid')
      )))))))
$$;

NOTIFY pgrst, 'reload schema';
