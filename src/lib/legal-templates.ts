import type { LegalKey } from "./legal-pages";
import { newSection, type PageSection } from "./pages";

// Editorial skeletons for the three legal documents. Each call returns fresh objects so independent
// drafts get independent copies. body is plain text with paragraphs separated by blank lines;
// formatting added in the CMS still belongs to textFormats. Missing data is marked
// [DO UZUPEŁNIENIA: …], conditional topics [DO WERYFIKACJI: …]. These are materials for editing,
// not texts ready for publication.
function section(key: LegalKey, i: number, title: string, body: string): PageSection {
  return { ...newSection("text"), id: `${key}-${i + 1}`, heading: `§ ${i + 1}. ${title}`, body };
}

const regulamin: { title: string; body: string }[] = [
  {
    title: "Postanowienia ogólne",
    body: `Niniejszy regulamin określa zasady korzystania z serwisu internetowego Tata Na Baczności (zwanego dalej „Serwisem”), prowadzonego przez operatora wskazanego w sekcji „Dane operatora TnB” na końcu tego dokumentu oraz w ustawieniach platformy.

Serwis umożliwia m.in. przeglądanie artykułów, odsłuch podcastów, korzystanie z biblioteki materiałów, udział w rozmowach społeczności, zgłaszanie się na spotkania i konsultacje, a także — w zakresie faktycznie oferowanym — zakup materiałów i usług. Zakres dostępnych funkcji może ulegać zmianom.

Regulamin obowiązuje każdego użytkownika korzystającego z Serwisu, niezależnie od tego, czy założył konto. Korzystanie z Serwisu oznacza akceptację niniejszego regulaminu.

[DO UZUPEŁNIENIA: ewentualna nazwa organu prowadzącego, jeśli operator działa w ramach organizacji lub fundacji]`,
  },
  {
    title: "Definicje",
    body: `„Serwis” — platforma internetowa Tata Na Baczności dostępna pod adresem tatanabacznosci.pl.

„Użytkownik” — każda osoba korzystająca z Serwisu.

„Konto” — indywidualne konto Użytkownika w Serwisie, umożliwiające korzystanie z funkcji wymagających logowania.

„Treści” — teksty, nagrania, obrazy i inne materiały udostępniane w Serwisie przez operatora lub Użytkowników.

„Materiały premium” — treści udostępniane na zasadach określonych przez operatora, w tym materiały w bibliotece wymagające zakupu lub uprawnień.

„Społeczność” — przestrzeń rozmów i wymiany treści między Użytkownikami w ramach Serwisu.`,
  },
  {
    title: "Konto użytkownika i wymagania techniczne",
    body: `Konto w Serwisie może założyć osoba pełnoletnia lub niepełnoletnia za zgodą przedstawiciela ustawowego. Podczas rejestracji Użytkownik podaje prawdziwe dane.

Użytkownik zobowiązuje się do zachowania w tajemnicy danych logowania (w tym hasła) i ponosi odpowiedzialność za wszelkie działania podejmowane z wykorzystaniem jego konta. Niezwłocznie po zauważeniu nieautoryzowanego dostępu Użytkownik powinien powiadomić operatora.

Korzystanie z niektórych funkcji Serwisu (np. odtwarzanie podcastów, osadzone treści zewnętrzne) wymaga włączenia odpowiednich technologii w przeglądarce. Szczegóły dotyczące plików cookies i pamięci przeglądarki opisuje odrębna polityka cookies.`,
  },
  {
    title: "Zasady korzystania z Serwisu",
    body: `Użytkownik korzysta z Serwisu w sposób zgodny z prawem, regulaminem i dobrymi obyczajami. W szczególności zabronione jest:

— publikowanie treści naruszających prawa osób trzecich, w tym prawa autorskie, wizerunek i dobra osobiste;

— rozpowszechnianie treści o charakterze obraźliwym, zniesławczym, dyskryminującym lub w inny sposób niedozwolonym;

— podejmowanie działań mogących zakłócić działanie Serwisu, w tym prób nieautoryzowanego dostępu, przeciążania infrastruktury lub wprowadzania złośliwego oprogramowania;

— wykorzystywanie Serwisu do celów handlowych bez zgody operatora, z wyjątkiem funkcji przeznaczonych do tego celu (np. sklepu).`,
  },
  {
    title: "Treści użytkowników i moderacja",
    body: `Użytkownicy mogą publikować treści w przestrzeni społeczności Serwisu. Publikując treść, Użytkownik oświadcza, że posiada do niej odpowiednie prawa i że treść nie narusza obowiązujących przepisów ani praw osób trzecich.

Operator zastrzega sobie prawo do moderacji, ukrywania lub usuwania treści, które naruszają regulamin, prawo lub zasady współżycia społecznego. Operator może również ograniczyć lub zawiesić możliwość publikowania treści przez Użytkownika naruszającego regulamin.

Prawa autorskie do treści publikowanych przez Użytkowników pozostają przy ich twórcach. Publikując treść w Serwisie, Użytkownik udziela operatorowi nieodpłatnej licencji na jej wyświetlanie i przechowywanie w Serwisie w zakresie niezbędnym do świadczenia usługi.

[DO WERYFIKACJI: Serwis udostępnia przestrzeń społeczności, w której Użytkownicy publikują i przechowują treści. Operator świadczy w tym zakresie usługę hostingu w rozumieniu rozporządzenia o usługach cyfrowych (DSA), niezależnie od tego, czy jest platformą online. Zgodnie z art. 16 DSA dopisz: (a) mechanizm zgłaszania treści niedozwolonych (notice-and-action), (b) informację o możliwości skontaktowania się w sprawie treści niedozwolonych, (c) informację o średnich czasach rozpatrywania zgłoszeń. Nie usuwaj tego akapitu, dopóki Serwis przechowuje treści publikowane przez Użytkowników.]`,
  },
  {
    title: "Sklep, płatności i dostawa",
    body: `[DO WERYFIKACJI: ten paragraf dotyczy tylko funkcji sprzedaży faktycznie oferowanych w Serwisie. Usuń lub dostosuj, jeśli sklep nie jest uruchomiony.]

W zakresie, w jakim Serwis umożliwia zakup materiałów lub usług, sprzedaż odbywa się na zasadach określonych w opisie oferowanego produktu. Cena i warunki dostawy są podane przy każdym produkcie.

Płatności są przetwarzane przez zewnętrznego operatora płatności. Złożenie zamówienia stanowi zawarcie umowy sprzedaży.

Dostawa fizycznych zamówień realizowana jest za pośrednictwem InPost. Szczegóły dostawy (termin, koszt) są podane przy zamówieniu.

Konsumentowi przysługuje prawo odstąpienia od umowy zawartej na odległość w terminie 14 dni bez podania przyczyny. Bieg terminu liczy się:

— dla zamówień fizycznych — od odebrania zamówienia;

— dla usług i treści cyfrowych niedostarczanych na nośniku materialnym — od zawarcia umowy.

[DO WERYFIKACJI: opisz wyjątki od prawa odstąpienia osobno dla faktycznie oferowanych usług i treści cyfrowych. Dla płatnych treści cyfrowych niedostarczanych na nośniku materialnym sprawdź wszystkie przesłanki z art. 38 ust. 1 pkt 13 ustawy o prawach konsumenta, w tym przekazanie konsumentowi wymaganego potwierdzenia.]

Szczegółowe warunki i formularz odstąpienia są dostępne [DO UZUPEŁNIENIA: wskaż miejsce, np. w opisie produktu lub odrębnym dokumencie].

[DO UZUPEŁNIENIA: nazwa operatora płatności, jeśli jest znana; ewentualne dodatkowe warunki dostawy i zwrotów]`,
  },
  {
    title: "Biblioteka i materiały premium",
    body: `Biblioteka Serwisu zawiera materiały udostępniane nieodpłatnie oraz materiały premium. Dostęp do materiałów premium może wymagać zakupu lub posiadania odpowiednich uprawnień.

Treści udostępniane w bibliotece są chronione prawem autorskim. Użytkownik może korzystać z nich wyłącznie do celów osobistych i nie może ich dalej rozpowszechniać, kopiować ani udostępniać osobom trzecim, chyba że operator wyraźnie wskazał inaczej.

Linki do pobierania materiałów są osobiste i nie mogą być przekazywane dalej. Operator zastrzega sobie prawo do ograniczenia lub cofnięcia dostępu w przypadku naruszenia niniejszych zasad.`,
  },
  {
    title: "Newsletter",
    body: `Serwis oferuje zapis do newslettera. Zapis odbywa się na podstawie dobrowolnej zgody Użytkownika. W przypadku włączonego mechanizmu double opt-in, subskrypcja zostaje aktywowana po potwierdzeniu poprzez link przesłany na podany adres e-mail.

Użytkownik może wypisać się z newslettera w każdej chwili, korzystając z linku rezygnacji w każdej wiadomości lub przez ustawienia konta.

Szczegóły dotyczące przetwarzania danych w związku z newsletterem opisuje polityka prywatności.`,
  },
  {
    title: "Spotkania i konsultacje",
    body: `Serwis umożliwia zgłaszanie się na spotkania i konsultacje. Warunki uczestnictwa, w tym ewentualne koszty, terminy i formę, określono w opisie każdego spotkania.

Rezerwacja miejsca następuje poprzez formularz w Serwisie. Użytkownik zobowiązuje się do podania prawdziwych danych kontaktowych niezbędnych do organizacji spotkania.

W przypadku odwołania spotkania przez operatora, Użytkownikowi przysługuje zwrot ewentualnej wpłaty lub możliwość przeniesienia terminu. Warunki odwołania przez Użytkownika określono w opisie spotkania.

[DO UZUPEŁNIENIA: ewentualne zasady zwrotów i anulacji dla płatnych spotkań]`,
  },
  {
    title: "Zakończenie korzystania z Serwisu",
    body: `Użytkownik może w każdej chwili zrezygnować z korzystania z Serwisu i usunąć swoje konto. Usunięcie konta powoduje zablokowanie dostępu i zaprzestanie świadczenia usług na rzecz danego Użytkownika.

Operator zastrzega sobie prawo do rozwiązania umowy i zablokowania konta w przypadku naruszenia regulaminu, w szczególności powtarzającego się publikowania treści niedozwolonych lub działań zakłócających funkcjonowanie Serwisu.

Dane osobowe Użytkownika są przetwarzane po usunięciu konta zgodnie z polityką prywatności, w tym w zakresie wymaganym przez prawo.`,
  },
  {
    title: "Reklamacje",
    body: `Użytkownik może zgłaszać reklamacje dotyczące funkcjonowania Serwisu lub świadczonych usług. Reklamacje należy kierować na adres e-mail wskazany w sekcji „Dane operatora TnB”.

Operator rozpatrzy reklamację niezwłocznie, nie później niż w terminie 14 dni od jej otrzymania. Odpowiedź zostanie przesłana na adres podany w reklamacji.

[DO UZUPEŁNIENIA: wskaż właściwy dla operatora podmiot pozasądowego rozwiązywania sporów konsumenckich (ADR), jego aktualny adres internetowy oraz zasady skorzystania z procedury. Jeśli informujesz o Europejskim Centrum Konsumenckim, zaznacz, że pomaga w sporach transgranicznych.]`,
  },
  {
    title: "Zmiany regulaminu",
    body: `Operator zastrzega sobie prawo do zmiany niniejszego regulaminu. Zmiany wchodzą w życie z dniem opublikowania zaktualizowanej treści w Serwisie. W przypadku zmian istotnie wpływających na uprawnienia Użytkowników posiadających konta, operator poinformuje ich o zmianie drogą elektroniczną.

Każda wersja regulaminu wskazuje datę ostatniej aktualizacji. Użytkownik powinien okresowo zapoznawać się z aktualną treścią dokumentu.`,
  },
];

const prywatnosc: { title: string; body: string }[] = [
  {
    title: "Administrator danych i kontakt",
    body: `Administratorem danych osobowych w Serwisie Tata Na Baczności jest operator wskazany w sekcji „Dane operatora TnB” na końcu tego dokumentu oraz w ustawieniach platformy.

W sprawach związanych z ochroną danych osobowych można skontaktować się z administratorem za pomocą adresu e-mail i telefonu wskazanych w sekcji „Dane operatora TnB”.

[DO UZUPEŁNIENIA: jeśli wyznaczono Inspektora Ochrony Danych, dopisz jego dane kontaktowe; jeśli administrator działa wspólnie z innym podmiotem (administrator współny), dopisz tę informację]`,
  },
  {
    title: "Cele i podstawy prawne przetwarzania danych",
    body: `Pana/Pani dane osobowe są przetwarzane w następujących celach i na następujących podstawach prawnych:

— świadczenie usług wymagających konta (np. społeczność, biblioteka, spotkania) — podstawa: art. 6 ust. 1 lit. b RODO (niezbędność do wykonania umowy);

— wypełnianie obowiązków prawnych (np. wystawianie i przechowywanie faktur, realizacja uprawnień konsumenta) — podstawa: art. 6 ust. 1 lit. c RODO;

— marketing własny (newsletter) — podstawa: art. 6 ust. 1 lit. a RODO (zgoda) lub, w zakresie informacji o własnych produktach, art. 6 ust. 1 lit. f RODO (uzasadniony interes);

— bezpieczeństwo i prawidłowe funkcjonowanie Serwisu, w tym zapobieganie nadużyciom — podstawa: art. 6 ust. 1 lit. f RODO;

— osadzenie treści zewnętrznych (YouTube, Instagram, czcionki Google) — podstawa: art. 6 ust. 1 lit. a RODO (zgoda wyrażona w ustawieniach cookies).

[DO WERYFIKACJI: zweryfikuj, które cele i podstawy odpowiadają faktycznie oferowanym funkcjom i usuń niepotrzebne]`,
  },
  {
    title: "Zakres przetwarzanych danych",
    body: `W zależności od zakresu korzystania z Serwisu administrator może przetwarzać następujące kategorie danych:

— dane podane przy rejestracji konta i w profilu (np. imię, nazwisko, nazwa wyświetlana, adres e-mail);

— dane z formularzy kontaktowych, zgłoszeń na spotkania i konsultacje;

— dane dotyczące aktywności w Serwisie (np. publikowane treści, komentarze, udział w spotkaniach);

— dane techniczne (adres IP, typ przeglądarki, dane o urządzeniu) w zakresie niezbędnym do świadczenia usług i bezpieczeństwa;

— dane zamówień i płatności w zakresie oferowanej sprzedaży.`,
  },
  {
    title: "Źródła danych",
    body: `Dane osobowe pochodzą bezpośrednio od osób, których dotyczą — podawane przy rejestracji konta, wypełnianiu formularzy i korzystaniu z funkcji Serwisu.

Część danych technicznych (np. adres IP) jest rejestrowana automatycznie w związku z korzystaniem z Serwisu.

[DO UZUPEŁNIENIA: jeśli dane pozyskiwane są również z innych źródeł, wymień je]`,
  },
  {
    title: "Odbiorcy danych",
    body: `Dane osobowe mogą być przekazywane następującym kategoriom odbiorców:

— dostawcy usług infrastruktury technicznej (hosting, baza danych) — Supabase;

— dostawca usług płatności (w zakresie sprzedaży) [DO UZUPEŁNIENIA: nazwa operatora płatności];

— dostawca usług dostawy InPost (w zakresie zamówień fizycznych);

— dostawcy osadzonych treści zewnętrznych: Google LLC (YouTube, czcionki Google) i Meta Platforms (Instagram) — wyłącznie po wyrażeniu zgody w ustawieniach cookies;

— podmioty wspierające operatora w zakresie księgowości i obsługi prawnej.

Odbiorcy przetwarzają dane w zakresie niezbędnym do świadczenia powierzonych usług i na podstawie odpowiednich umów powierzenia.`,
  },
  {
    title: "Transfery do państw trzecich",
    body: `[DO WERYFIKACJI: ten paragraf dotyczy tylko sytuacji, w których dane są przekazywane do państw spoza Europejskiego Obszaru Gospodarczego. Usuń, jeśli nie ma takich transferów.]

W zakresie, w jakim dane są przekazywane do dostawców z siedzibą poza Europejskim Obszarem Gospodarczym (np. Google LLC, Meta Platforms), transfer odbywa się na podstawie decyzji stwierdzających odpowiedni stopień ochrony lub standardowych klauzul umownych przyjętych przez Komisję Europejską, uzupełnionych o dodatkowe zabezpieczenia.`,
  },
  {
    title: "Okres przechowywania danych",
    body: `Dane osobowe są przechowywane przez okres niezbędny do realizacji celów, dla których zostały zebrane, tj.:

— dane konta — przez okres trwania konta, a następnie przez okres wymagany przepisami prawa lub do czasu wniesienia sprzeciwu;

— dane zamówień i płatności — przez okres wymagany przepisami podatkowymi i księgowymi;

— dane z formularzy kontaktowych i zgłoszeń — przez okres niezbędny do obsługi zgłoszenia, a następnie przez okres przedawnienia roszczeń;

— dane techniczne — przez okres niezbędny do zapewnienia bezpieczeństwa i zapobiegania nadużyciom.

Po upływie okresu przechowywania dane są usuwane lub anonimizowane.`,
  },
  {
    title: "Prawa osoby, której dane dotyczą",
    body: `Zgodnie z RODO przysługuje Panu/Pani prawo do:

— dostępu do danych (art. 15 RODO);

— sprostowania danych (art. 16 RODO);

— usunięcia danych (art. 17 RODO), z zastrzeżeniem przypadków, w których usunięcie nie jest wymagane lub dozwolone;

— ograniczenia przetwarzania (art. 18 RODO);

— przenoszenia danych (art. 20 RODO);

— sprzeciwu wobec przetwarzania opartego na uzasadnionym interesie (art. 21 RODO);

— wycofania zgody w dowolnym momencie, bez wpływu na zgodność z prawem przetwarzania dokonanego przed jej wycofaniem.

Aby skorzystać z praw, należy skontaktować się z administratorem za pomocą danych wskazanych w sekcji „Dane operatora TnB”.`,
  },
  {
    title: "Skarga do Prezesa UODO",
    body: `Jeśli uzna Pan/Pani, że przetwarzanie danych osobowych narusza przepisy RODO, ma Pan/Pani prawo wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).`,
  },
  {
    title: "Wymóg podania danych",
    body: `Podanie danych osobowych jest dobrowolne, jednakże w zakresie, w jakim dane są niezbędne do założenia konta, zawarcia umowy lub skorzystania z danej funkcji Serwisu, ich niepodanie uniemożliwia lub ogranicza skorzystanie z tej funkcji.

[DO WERYFIKACJI: regulamin dopuszcza założenie konta przez osobę niepełnoletnią za zgodą przedstawiciela ustawowego. Jeśli ta funkcja jest faktycznie oferowana, zweryfikuj zgodność z art. 8 RODO (warunki zgody dziecka na przetwarzanie w usługach społeczeństwa informacyjnego) i dopisz stosowne informacje dla przedstawicieli ustawowych.]`,
  },
  {
    title: "Zautomatyzowane podejmowanie decyzji i profilowanie",
    body: `[DO WERYFIKACJI: zweryfikuj, czy Serwis stosuje profilowanie lub automatyczne podejmowanie decyzji. Usuń ten paragraf, jeśli nie.]

Pana/Pani dane nie są wykorzystywane do w pełni zautomatyzowanego podejmowania decyzji wywołujących skutki prawne lub w podobny sposób na Pana/Pani istotnie wpływających. Ewentualne rekomendacje treści opierają się na ustawieniach konta i aktywności w Serwisie i nie stanowią profilowania w rozumieniu art. 22 RODO.`,
  },
  {
    title: "Cookies i technologie śledzące",
    body: `Serwis korzysta z plików cookies i technologii pokrewnych. Szczegóły dotyczące rodzajów plików cookies, ich celów, czasów przechowywania i sposobu zmiany zgody opisuje odrębna polityka cookies.`,
  },
];

const cookies: { title: string; body: string }[] = [
  {
    title: "Informacje ogólne",
    body: `Serwis Tata Na Baczności korzysta z plików cookies i technologii pokrewnych (zwanych łącznie „cookies”). Cookies to niewielkie pliki tekstowe przechowywane w Pana/Pani urządzeniu podczas odwiedzania Serwisu.

Niezbędne cookies są przechowywane na podstawie uzasadnionego interesu lub wymogu technicznego i nie wymagają zgody. Pozostałe cookies są umieszczane wyłącznie po wyrażeniu przez Pana/Pani zgody, którą może Pan/Pani cofnąć w każdej chwili.

Niniejsza polityka opisuje rodzaje cookies stosowanych w Serwisie, ich cele, czasy przechowywania i sposób zmiany wyboru.`,
  },
  {
    title: "Cookies niezbędne",
    body: `Cookies niezbędne umożliwiają funkcjonowanie Serwisu, w tym:

— utrzymanie sesji logowania;

— powrót do strony po logowaniu;

— zapis Pana/Pani wyboru dotyczącego pozostałych kategorii cookies (na 180 dni).

Cookies niezbędne są zawsze aktywne i nie można ich wyłączyć w ustawieniach Serwisu. Ich podstawą prawną jest art. 6 ust. 1 lit. f RODO (uzasadniony interes polegający na zapewnieniu działania Serwisu).`,
  },
  {
    title: "YouTube",
    body: `Serwis osadza filmy i miniatury z YouTube, usługi świadczonej przez Google LLC. Po włączeniu tej kategorii Google otrzymuje m.in. Pana/Pani adres IP i może korzystać z pamięci przeglądarki.

Cel: odtwarzanie treści wideo, prezentacja miniatur.

Podstawa: zgoda (art. 6 ust. 1 lit. a RODO).`,
  },
  {
    title: "Instagram",
    body: `Serwis osadza miniatury rolek z Instagramu, usługi świadczonej przez Meta Platforms. Przy pobraniu miniatur Meta otrzymuje m.in. Pana/Pani adres IP.

Cel: prezentacja rolek z Instagrama.

Podstawa: zgoda (art. 6 ust. 1 lit. a RODO).`,
  },
  {
    title: "Czcionki Google",
    body: `Serwis korzysta z czcionek Cormorant Garamond i Jost, pobieranych z Google Fonts. Po włączeniu tej kategorii Google otrzymuje adres IP przy pobieraniu krojów pisma. Bez zgody Serwis użyje czcionek urządzenia.

Cel: zapewnienie spójnej typografii.

Podstawa: zgoda (art. 6 ust. 1 lit. a RODO).`,
  },
  {
    title: "Wznawianie podcastów",
    body: `Serwis może zapamiętywać miejsce odsłuchu podcastów na danym urządzeniu. Funkcja ta jest realizowana przez lokalną pamięć przeglądarki i nie wymaga wysyłania danych do serwera.

Wyłączenie tej kategorii usuwa lokalny postęp odsłuchu. Ulubione odcinki i synchronizacja z kontem działają osobno.

Podstawa: zgoda (art. 6 ust. 1 lit. a RODO).`,
  },
  {
    title: "Dostawcy i odbiorcy danych",
    body: `W zakresie poszczególnych kategorii cookies dane mogą być przekazywane:

— Google LLC — w związku z YouTube i czcionkami Google;

— Meta Platforms — w związku z miniaturami Instagrama.

Dane techniczne związane z cookies niezbędnymi są przetwarzane przez operatora Serwisu i jego dostawcę infrastruktury (Supabase) w zakresie niezbędnym do działania Serwisu.

[DO UZUPEŁNIENIA: jeśli stosowane są dodatkowe narzędzia analityczne lub reklamowe, wymień je tutaj]`,
  },
  {
    title: "Czas przechowywania plików cookies",
    body: `Cookies niezbędne są przechowywane przez czas trwania sesji (cookies sesyjne) lub przez 180 dni (cookies zapisujące wybór).

Wybór dotyczący opcjonalnych kategorii cookies (YouTube, Instagram, czcionki Google, wznawianie podcastów) jest zapamiętywany przez Serwis na 180 dni. Po tym czasie Serwis ponownie poprosi o wybór.

Samodzielne pliki cookies umieszczane przez dostawców osadzonych treści (YouTube/Google, Instagram/Meta, Google Fonts) podlegają własnym politykom prywatności tych dostawców i mogą być przechowywane przez inne okresy. Wycofanie zgody w Serwisie nie usuwa automatycznie plików zapisanych wcześniej przez dostawców zewnętrznych. Można je usunąć w ustawieniach przeglądarki.`,
  },
  {
    title: "Zmiana i wycofanie zgody",
    body: `Swoją zgodę może Pan/Pani zmienić lub wycofać w każdej chwili, korzystając z ustawień cookies dostępnych w stopce Serwisu lub na tej stronie.

Wycofanie zgody powoduje zaprzestanie umieszczania i odczytywania plików cookies w danej kategorii. Nie wpływa na zgodność z prawem przetwarzania dokonanego przed wycofaniem zgody.

Wybór zapisany jest na 180 dni. Po tym czasie lub po wyczyszczeniu pamięci przeglądarki Serwis ponownie poprosi o wybór.`,
  },
];

const TEMPLATES: Record<LegalKey, { title: string; body: string }[]> = {
  regulamin,
  "polityka-prywatnosci": prywatnosc,
  "polityka-cookies": cookies,
};

export function legalTemplate(key: LegalKey): PageSection[] {
  const template = TEMPLATES[key];
  return template.map((entry, i) => section(key, i, entry.title, entry.body));
}
