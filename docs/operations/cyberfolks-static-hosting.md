# Hosting CyberFolks — rozpoznanie i reguły statycznego `dist/`

Stan na 2026-12-15. Rozpoznanie i zmiany w repozytorium; niczego nie wdrożono na hosting.

## Co jest w repozytorium

- `.github/workflows/ci.yml` buduje `dist/` i publikuje je jako artefakt Actions (`tnb-react-spa-dist-<sha>`, retencja 14 dni). Nie ma kroku wysyłki na hosting.
- Pozostałe workflow (`supabase-migrations.yml`, `supabase-deploy-migration.yml`) dotyczą bazy, nie hostingu.
- W repozytorium nie ma konfiguracji FTP/SFTP/SSH ani webhooka CyberFolks. Jeśli taki mechanizm istnieje, jest skonfigurowany poza repozytorium i nie został potwierdzony.

## Reguły `public/.htaccess` (kopiowane do `dist/.htaccess`)

| Reguła | Skutek |
| --- | --- |
| fallback `RewriteRule . /index.html [L]` | odświeżenie i bezpośrednie wejście na każdą trasę SPA |
| `RewriteRule ^assets/ - [R=404,L]` po warunku `!-f` | brakujący plik builda zwraca 404 zamiast powłoki aplikacji |
| `Cache-Control: public, max-age=31536000, immutable` dla `/assets/` | pliki z odciskiem w nazwie są trzymane w pamięci podręcznej |
| `Cache-Control: no-cache` dla `index.html` | nowe wydanie jest widoczne od razu |
| `X-Content-Type-Options: nosniff` | przeglądarka nie zgaduje typu pliku |
| przekazanie `/api/public/instagram/callback` | callback Meta trafia do `tnb-voice` |

Sprawdzone 2026-12-15 na Apache 2.4.71 z prawdziwym `dist/`: trasy głębokie (także z ukośnikiem, parametrami i polskimi znakami) 200 z `no-cache`; istniejący plik `/assets/*.js` 200 z `immutable`; brakujące `/assets/*` 404; callback 302 z zachowanym query.

`node scripts/check-static-hosting.mjs dist` (krok CI) sprawdza obecność i kolejność tych reguł oraz to, że każdy lokalny plik wskazany w `index.html` istnieje.

## Do potwierdzenia na CyberFolks (nie sprawdzono)

- CyberFolks używa LiteSpeed. Reguły korzystają tylko z `mod_rewrite` i `mod_headers` (`Header … env=`), ale ich działanie na LiteSpeed trzeba potwierdzić na stagingu: nagłówki `Cache-Control` oraz 404 dla `/assets/nie-ma.js`.
- Wymuszenie HTTPS i wybór adresu kanonicznego (z `www` lub bez) nie są w `.htaccess`. Najbezpieczniej włączyć je w panelu CyberFolks; reguła w pliku może zapętlić przekierowania za proxy.
- Katalog docelowy domeny (`public_html` lub inny) i sposób wysyłki plików.

## Proponowany bezpieczny staging (wymaga decyzji właściciela)

1. Subdomena, np. `staging.tatanabacznosci.pl`, z osobnym katalogiem i `X-Robots-Tag: noindex` ustawionym w panelu.
2. Ręczne wgranie artefaktu `dist/` z zielonego przebiegu CI.
3. Sprawdzenie: trasy głębokie po odświeżeniu, nagłówki, 404 dla brakujących plików, logowanie.
4. Dopiero potem autodeploy: osobny workflow uruchamiany ręcznie (`workflow_dispatch`), wysyłający artefakt na staging.

Wymagania stagingu po stronie backendu, każde za osobną zgodą: adres stagingu w dozwolonych adresach powrotu logowania oraz w allowliście CORS funkcji, które ją stosują.

Proponowane nazwy sekretów autodeployu (do utworzenia przez właściciela, nie istnieją): `CYBERFOLKS_SFTP_HOST`, `CYBERFOLKS_SFTP_USER`, `CYBERFOLKS_SFTP_KEY` (albo `CYBERFOLKS_FTP_PASSWORD`), `CYBERFOLKS_STAGING_DIR`, `CYBERFOLKS_PRODUCTION_DIR`.
