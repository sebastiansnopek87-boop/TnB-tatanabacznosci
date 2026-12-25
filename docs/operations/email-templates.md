# Poczta TNB

Wszystkie aktywne wiadomości Edge korzystają ze wspólnego szablonu `supabase/functions/_shared/email-layout.ts`. Wersja HTML i tekstowa zawierają kontakt oraz informacje o prywatności; logo jest aktualizowane przez publiczny endpoint aktywnej marki. Bez śledzących pikseli i przekierowań reklamowych.

## Supabase Auth (hosting)

W Auth → Email Templates włącz właściwe szablony. Poniższe pliki mają gotową treść HTML. Nie zmieniaj zmiennych Go ani konfiguracji adresów przekierowań. `config.toml` dotyczy lokalnej instancji, nie zastępuje konfiguracji hostingu.

| Typ / plik | Temat |
|---|---|
| `supabase/templates/confirmation.html` | Potwierdź swój adres e-mail |
| `supabase/templates/invite.html` | Załóż hasło do konta TNB |
| `supabase/templates/recovery.html` | Ustaw nowe hasło do TNB |
| `supabase/templates/magic_link.html` | Twój link do logowania w TNB |
| `supabase/templates/email_change.html` | Potwierdź zmianę adresu e-mail w TNB |
| `supabase/templates/reauthentication.html` | Kod weryfikacyjny TNB |
| `supabase/templates/password_changed_notification.html` | Hasło do konta TNB zostało zmienione |
| `supabase/templates/email_changed_notification.html` | Adres e-mail konta TNB został zmieniony |
| `supabase/templates/phone_changed_notification.html` | Numer telefonu konta TNB został zmieniony |
| `supabase/templates/identity_linked_notification.html` | Dodano metodę logowania do konta TNB |
| `supabase/templates/identity_unlinked_notification.html` | Usunięto metodę logowania z konta TNB |
| `supabase/templates/mfa_factor_enrolled_notification.html` | Dodano metodę weryfikacji konta TNB |
| `supabase/templates/mfa_factor_unenrolled_notification.html` | Usunięto metodę weryfikacji konta TNB |

Powiadomienia o bezpieczeństwie są wysyłane, jeśli dany typ jest włączony w Auth. Kod reautoryzacji to `{{ .Token }}`; pozostałe linki uwierzytelniające używają `{{ .ConfirmationURL }}`.

## Test dostarczalności

Sprawdź SPF, DKIM oraz DMARC dla faktycznego nadawcy, zgodność domeny From z uwierzytelnieniem, PTR serwera pocztowego, TLS i wyniki Authentication-Results w otrzymanej wiadomości. Wyślij próbkę do Gmail, WP i Outlook. Przy newsletterze nagłówki List-Unsubscribe i List-Unsubscribe-Post uzupełniają widoczny link wypisu; operator powinien podpisywać nagłówki DKIM. Włącz usługę tylko dla świadomych subskrybentów. Nie dodawaj marketingu do wiadomości transakcyjnych.

## Dane osobowe

Stopka jest krótką informacją i prowadzi do polityki prywatności; do czasu ustalenia aktualnego administratora danych, jego adresu korespondencyjnego, dostawców, okresów retencji i zatwierdzenia dokumentów nie stanowi kompletnej realizacji obowiązku informacyjnego. Nie używaj danych przyszłej, niezarejestrowanej fundacji jako istniejącego administratora.
