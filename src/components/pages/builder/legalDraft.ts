import type { PublicPlatformSettings } from "@/lib/platform-types";
import type { Catalog } from "@/lib/api/basket";

export const templates: Record<"regulamin" | "polityka-prywatnosci", [string,string][]> = {
  regulamin: [
  [
    "Kto prowadzi TnB",
    "Usługodawcą serwisu tatanabacznosci.pl i sprzedawcą we własnym imieniu jest {{firma}}. Adres siedziby, korespondencji, reklamacji i zwrotów — {{adres}}. Kontakt w języku polskim — {{kontakt}}. Dalej używamy nazwy „TnB”.\nTen sam kontakt służy użytkownikom i organom do zgłoszeń dotyczących treści. Korespondencję elektroniczną obsługuje człowiek. Regulamin można bezpłatnie zapisać lub wydrukować przed zawarciem umowy."
  ],
  [
    "Zakres i zawarcie umowy",
    "Regulamin obejmuje dostępne w danym czasie funkcje TnB. Przeglądanie stron, wyszukiwanie i odsłuch publicznych nagrań rozpoczyna się na żądanie użytkownika i kończy wraz z zakończeniem korzystania. Konto, zamówienia i zapisy na spotkania podlegają zasadom poniżej. Dostęp do płatnej funkcji wymaga wcześniejszej informacji o cenie i wyraźnego zamówienia.\nOsoba małoletnia korzysta z usług w granicach swojej zdolności do czynności prawnych, z wymaganą prawem zgodą przedstawiciela ustawowego. Przy usługach opartych na zgodzie na przetwarzanie danych dziecka poniżej 16 lat potrzebna jest zgoda lub aprobata opiekuna, gdy wymaga tego RODO."
  ],
  [
    "Wymagania i bezpieczeństwo",
    "Potrzebujesz internetu i aktualnej przeglądarki obsługującej JavaScript, szyfrowane połączenia i pamięć niezbędną do sesji. Do zamówień i konta potrzebny jest e-mail, do plików odpowiedni czytnik i wolne miejsce, do odsłuchu urządzenie z dźwiękiem. Dodatkowe wymagania podajemy w ofercie.\nChroń hasło i kody, sprawdzaj adres strony. Próby podszywania się, złośliwe pliki i wyłudzenia zgłaszaj do TnB. Zabronione jest zakłócanie serwisu, omijanie zabezpieczeń i dostarczanie bezprawnych treści."
  ],
  [
    "Konto i zakończenie korzystania",
    "Konto Moje TnB jest dobrowolne i bezpłatne. Podaj prawdziwe dane wymagane w formularzu, zaakceptuj regulamin i potwierdź adres zgodnie z instrukcją. Umowa na czas nieoznaczony powstaje po aktywacji konta. Przy zakupie lub komentarzu rejestrację wybierasz osobno. Sam zakup lub komentarz nie tworzy konta.\nMożesz wypowiedzieć umowę w każdej chwili, bez opłat, pisząc do TnB. Przed zamknięciem konta możemy potwierdzić Twoją tożsamość. Zamknięcie nie odbiera praw z zamówień. W sprawie ponownego dostępu do kupionych materiałów skontaktuj się z nami."
  ],
  [
    "Zapowiedź, newsletter i powiadomienia",
    "Zapis na powiadomienie o premierze obejmuje potwierdzenie adresu i jednorazową wiadomość o starcie. Newsletter wymaga osobnego zapisu. Usługa rozpoczyna się po potwierdzeniu zgłoszenia. Zrezygnujesz bezpłatnie przez link w wiadomości lub pisząc do nas. Zapis na premierę wygasa po wysłaniu informacji.\nPowiadomienia push wymagają zgody urządzenia i można je wyciszyć. Rezygnacja z marketingu lub push nie wyłącza wiadomości potrzebnych do wykonania umowy."
  ],
  [
    "Spotkania i wydarzenia",
    "W ofercie określamy organizatora, termin, miejsce lub platformę, dostępność miejsc, koszt i warunki udziału. Wybierz dostępny termin, podaj dane wymagane do zapisu i zatwierdź rezerwację. Umowa powstaje po potwierdzeniu przyjęcia przez organizatora. Przy spotkaniach Zoom potrzebujesz zgodnej przeglądarki lub aplikacji, a do rozmowy mikrofonu.\nLink otrzymasz na e-mail około godziny przed spotkaniem lub po późniejszym zapisie. Na koncie sprawdzisz go w kalendarzu. Zmianę linku przekażemy mailowo i w Moje TnB. Nie udostępniaj zaproszenia osobom trzecim."
  ],
  [
    "Zmiany i charakter spotkań",
    "Jeśli nie możesz uczestniczyć, skorzystaj z dostępnej opcji rezygnacji lub napisz do nas. Przy webinarach bez opcji anulowania w panelu zachowujesz prawa ustawowe. Gdy organizator odwoła wydarzenie, zwróci pełną opłatę. Nowy termin wymaga Twojej akceptacji.\nSpotkania mają charakter społeczny i edukacyjny. Nie stanowią terapii, diagnozy ani pomocy interwencyjnej. Szanuj prywatność innych. Nagrywanie i rozpowszechnianie wizerunku lub głosu wymaga odpowiedniej podstawy prawnej. Nie nagrywamy spotkań bez wcześniejszego poinformowania uczestników i ustalenia takiej podstawy."
  ],
  [
    "Materiały, podcasty i prawa autorskie",
    "Możesz czytać, słuchać i korzystać z udostępnionych kopii na własne potrzeby w zakresie oferty. Zakup nie przenosi autorskich praw majątkowych. Publiczna redystrybucja, sprzedaż kopii i udostępnianie prywatnych linków wymagają uprawnienia. Zachowujesz prawo do dozwolonego użytku, w tym cytatu. Opis produktu wskazuje ograniczenia techniczne, znakowanie pliku, format, czas dostępu i zasady pobierania."
  ],
  [
    "Rozmowy i opinie",
    "Do publikacji w społeczności potrzebujesz konta. Przy opinii o podcaście gość podaje imię, nazwisko i e-mail. Konto pozostaje opcjonalne. Publicznie pokazujemy treść, wybrany podpis i ocenę, jeśli została dodana. Nie umieszczaj w nich danych kontaktowych, informacji o dzieciach ani prywatnych historii pozwalających rozpoznać inne osoby bez uprawnienia.\nOpinie o odcinkach wyrażają zdanie autorów. Nie potwierdzamy odsłuchania nagrania przez każdego komentującego. Nie kupuj ocen i nie manipuluj ich wynikiem."
  ],
  [
    "Twoje treści i zasady dyskusji",
    "Zachowujesz prawa do swoich materiałów. Udzielasz TnB nieodpłatnej, niewyłącznej licencji na czas udostępniania treści, na całym świecie ze względu na dostępność internetu. Obejmuje ona cyfrowe utrwalanie i zwielokrotnianie na serwerach oraz udostępnianie w wybranym przez Ciebie zakresie w TnB w miejscu i czasie wybranym przez odbiorcę. Możemy dostosować format techniczny. Wykorzystanie w odrębnej reklamie wymaga osobnego uprawnienia.\nDopuszczamy krytykę. Zakazujemy gróźb, nękania, nawoływania do nienawiści lub przemocy, oszustw, spamu i naruszania cudzych praw."
  ],
  [
    "Jak zgłosić naruszenie",
    "Zgłoszenie możesz przesłać na e-mail z § 1. Podaj dokładny link lub inne dane lokalizujące wpis, powody uznania go za bezprawny, imię i nazwisko lub nazwę oraz e-mail i oświadczenie, że w dobrej wierze uznajesz informacje za prawdziwe i kompletne. Wyjątek od podawania danych dotyczy zgłoszeń przestępstw wskazanych w art. 16 ust. 2 lit. c aktu o usługach cyfrowych.\nJeśli mamy kontakt elektroniczny, bez zbędnej zwłoki potwierdzimy odbiór i poinformujemy o decyzji oraz możliwościach jej zakwestionowania."
  ],
  [
    "Moderacja i odwołania",
    "Moderator ocenia kontekst, wagę, powtarzalność i skutki naruszenia z poszanowaniem wolności wypowiedzi. Może poprosić o korektę, ograniczyć widoczność lub usunąć wpis. Przy poważnym zagrożeniu lub powtarzanych naruszeniach może czasowo zawiesić konto albo rozwiązać umowę z ważnego powodu, po ostrzeżeniu, jeśli sytuacja na to pozwala.\nOsobie objętej decyzją przekazujemy zakres, czas, motywy, podstawę, udział automatyzacji i drogę odwołania, z wyjątkami ustawowymi. Przez co najmniej 6 miesięcy możesz bezpłatnie odwołać się e-mailem. Człowiek ponownie oceni sprawę i cofnie błędną decyzję. Możesz także iść do sądu."
  ],
  [
    "Biblioteka i Sklep",
    "Oba działy korzystają ze wspólnego koszyka. Karta produktu określa cechy, postać cyfrową lub fizyczną, dostępność i cenę końcową w złotych z należnymi podatkami. Koszt dostawy, ewentualne opłaty i łączną należność poznasz przed zamówieniem. Przy obniżce wskazujemy wymaganą cenę odniesienia, co do zasady najniższą z 30 dni przed obniżką, a dla krócej oferowanego produktu z okresu jego oferowania.\nPrzy materiale bezpłatnym wypełnij formularz odbioru. Udostępnienie następuje po przyjęciu zgłoszenia. Zgoda marketingowa nie jest warunkiem odbioru."
  ],
  [
    "Jak złożyć zamówienie",
    "Dodaj produkty do koszyka. Możesz usunąć pozycję, zmienić dostępną ilość i poprawić dane przed wysłaniem. Wskaż adres e-mail, dane do dostawy, jeśli potrzebne, oraz wybrane metody dostawy i płatności. Jeśli potrzebujesz faktury, podaj dane nabywcy, w tym NIP przy zakupie firmowym, przed złożeniem zamówienia.\nPrzyciskiem „Zamawiam z obowiązkiem zapłaty” składasz wiążącą ofertę zakupu. Umowa powstaje, gdy otrzymasz e-mail o przyjęciu zamówienia do realizacji. Samo techniczne potwierdzenie wpływu oferty nie oznacza jej przyjęcia. Potwierdzenie umowy wraz z warunkami przekazujemy na trwałym nośniku, np. w e-mailu."
  ],
  [
    "Płatność i dokumenty",
    "Zapłać w terminie i w sposób wskazany przed zamówieniem. Przy przelewie wpisz numer zamówienia i korzystaj z danych podanych przez TnB. Wpłatę przelewem tradycyjnym lub przelewem BLIK na telefon sprawdzamy na rachunku. Płatność online rozliczamy po potwierdzeniu przez wybranego operatora. Po bezskutecznym upływie dodatkowego odpowiedniego terminu z uprzedzeniem o skutkach możemy odstąpić od umowy w przypadkach przewidzianych prawem.\nDokumenty sprzedaży wystawiamy zgodnie z przepisami. Potwierdzenie zamówienia lub wpłaty nie jest paragonem fiskalnym."
  ],
  [
    "Towary i odbiór",
    "Dostawy realizujemy w Polsce metodami dostępnymi w kasie. Termin realizacji wskazujemy przed zakupem. Jeżeli nie uzgodniono inaczej, wydamy towar bez zbędnej zwłoki, najpóźniej w ciągu 30 dni od zawarcia umowy. Przy odbiorze osobistym nie wysyłamy paczki.\nPrzy dostawie oferowanej przez TnB ryzyko przypadkowej utraty lub uszkodzenia przechodzi na konsumenta przy odbiorze. Jeśli paczka jest uszkodzona, zdjęcie lub protokół ułatwią wyjaśnienie sprawy. Ich brak nie odbiera prawa do reklamacji."
  ],
  [
    "Dostęp cyfrowy",
    "Materiał udostępniamy bez zbędnej zwłoki po zawarciu umowy, chyba że uzgodniono inny termin, np. po potwierdzeniu płatności. Link trafi na e-mail, a przy zakupie z kontem materiał będzie także w Moje TnB. Wygaśnięcie linku technicznego nie skraca umówionego dostępu. W razie problemu napisz do nas.\nJeżeli nie dostarczymy treści lub usługi cyfrowej, wezwij nas do dostarczenia. Gdy nie zrobimy tego niezwłocznie lub w dodatkowym uzgodnionym terminie, możesz odstąpić. Wezwanie nie jest wymagane, gdy dostarczenie jest wyraźnie wykluczone lub minął istotny, uzgodniony termin."
  ],
  [
    "Kto i kiedy może odstąpić",
    "Konsument może bez przyczyny odstąpić od umowy na odległość w ciągu 14 dni. Uprawnienia z rozdziałów 4, 5a i 5b ustawy o prawach konsumenta mają też osoby fizyczne zawierające umowę bezpośrednio związaną z działalnością gospodarczą, gdy nie ma ona dla nich charakteru zawodowego.\nDla towaru termin biegnie od objęcia go w posiadanie przez Ciebie lub wskazaną osobę inną niż przewoźnik, przy osobnych dostawach jednego zamówienia od ostatniego towaru, partii lub części, przy regularnych dostawach przez czas oznaczony od pierwszego towaru. Dla pozostałych umów liczy się dzień zawarcia."
  ],
  [
    "Jak odstąpić i odesłać towar",
    "Przed upływem terminu wyślij jednoznaczne oświadczenie e-mailem lub pocztą na adres z § 1. Możesz użyć wzoru z § 24. Jeżeli w serwisie dostępna jest funkcja odstąpienia, możesz z niej skorzystać i potwierdzić zgłoszenie. Potwierdzimy elektroniczne zgłoszenie na trwałym nośniku.\nOdeślij towar w ciągu 14 dni od odstąpienia. Wystarczy nadać go w terminie. Pokrywasz bezpośredni koszt zwrotu, jeśli wcześniej Cię o tym poinformowaliśmy i nie przejęliśmy tego kosztu. Odpowiadasz za spadek wartości wynikający z korzystania ponad sprawdzenie cech i działania, jeśli otrzymałeś wymagane pouczenie."
  ],
  [
    "Zwrot pieniędzy i wyjątki",
    "Zwracamy wpłaty, w tym koszt najtańszej zwykłej dostawy z oferty przy zwrocie całości, do 14 dni od otrzymania oświadczenia, tą samą metodą, chyba że zgodzisz się na inną bez kosztu. Przy towarach możemy poczekać do ich zwrotu lub dowodu odesłania, zależnie od tego, co nastąpi wcześniej, chyba że sami odbieramy towar.\nPrawo odstąpienia nie przysługuje m.in. dla towaru nieprefabrykowanego wykonanego według Twojej specyfikacji lub do indywidualnych potrzeb. Wybór zwykłego rozmiaru nie wystarcza. Wyjątek dla wydarzeń dotyczy tylko usług objętych art. 38 ust. 1 pkt 12 ustawy w oznaczonym dniu lub okresie."
  ],
  [
    "Szybszy dostęp a odstąpienie",
    "Przy płatnej treści cyfrowej bez materialnego nośnika tracisz prawo odstąpienia dopiero po spełnieniu świadczenia, jeśli wcześniej wyraźnie zgodziłeś się na rozpoczęcie dostarczania, poinformowaliśmy Cię o utracie prawa i przyjąłeś to do wiadomości oraz przekazaliśmy wymagane potwierdzenie na trwałym nośniku. Samo opłacenie nie wystarcza.\nPrzy płatnej usłudze rozpoczętej przed terminem odstąpienia na Twoje wyraźne żądanie, po wymaganym pouczeniu, w razie odstąpienia zapłacisz proporcjonalnie za spełnioną część. Prawo wygasa po pełnym wykonaniu za uprzednią wyraźną zgodą i przyjęciu do wiadomości skutku po pouczeniu."
  ],
  [
    "Reklamacje i zgodność towaru",
    "Reklamację usługi lub produktu złóż na dane z § 1. Opisz problem, podaj kontakt, żądanie i w miarę możliwości numer zamówienia. Paragon nie jest jedynym dowodem. Konsumentowi odpowiemy na papierze lub innym trwałym nośniku w 14 dni od otrzymania. Brak odpowiedzi oznacza uznanie reklamacji, gdy tak stanowi ustawa.\nOdpowiadamy za niezgodność istniejącą przy dostawie, ujawnioną w ciągu dwóch lat, a przy dłuższej wskazanej trwałości przez ten okres. Możesz żądać naprawy lub wymiany na nasz koszt w rozsądnym czasie bez nadmiernych niedogodności. Ustawowe przesłanki pozwalają zmienić sposób albo odmówić, gdy oba są niemożliwe lub nadmiernie kosztowne. Gwarancja handlowa, jeśli została udzielona, działa według jej warunków i pozostaje niezależna od uprawnień ustawowych."
  ],
  [
    "Treści cyfrowe i dalsze roszczenia",
    "Dostarczamy wymagane aktualizacje, także bezpieczeństwa, i informujemy o nich przez okres dostarczania ciągłego lub czas rozsądnie oczekiwany przy dostawie jednorazowej. Przy dostawie jednorazowej lub częściami odpowiadamy za niezgodność istniejącą przy dostarczeniu ujawnioną w dwa lata, przy ciągłej przez okres dostarczania. Możesz żądać bezpłatnego doprowadzenia do zgodności w rozsądnym czasie bez nadmiernych niedogodności.\nPrzy towarze i świadczeniu cyfrowym m.in. po odmowie, nieskutecznej próbie, istotnej niezgodności lub gdy terminowe usunięcie jest wykluczone, możesz obniżyć cenę lub odstąpić. Przy towarze i płatnym świadczeniu cyfrowym nie odstąpisz z powodu nieistotnej niezgodności. Stosujemy art. 43a–43q ustawy, także do świadczeń w zamian za dane, gdy ustawa ma zastosowanie. Po odstąpieniu z powodu niezgodności towar oddajesz na nasz koszt. Zwrot należnej ceny nastąpi do 14 dni od otrzymania rzeczy lub dowodu jej odesłania, a przy obniżce lub świadczeniu cyfrowym od otrzymania oświadczenia."
  ],
  [
    "Spory, zmiany i wzór odstąpienia",
    "Możesz skorzystać z pomocy rzecznika konsumentów, Inspekcji Handlowej i informacji na polubowne.uokik.gov.pl. Po nierozwiązanej reklamacji przekażemy na trwałym nośniku stanowisko w sprawie udziału w postępowaniu pozasądowym. Zachowujesz prawo do właściwego sądu i bezwzględną ochronę wynikającą z prawa miejsca zwykłego pobytu w zakresie wynikającym z prawa UE.\nZmiany dla usług ciągłych z powodu zmiany prawa, bezpieczeństwa lub zakresu funkcji ogłosimy z uzasadnieniem na trwałym nośniku co najmniej 14 dni wcześniej. Możesz bezpłatnie wypowiedzieć umowę przed zmianą. Zmiany nie naruszają zawartych zamówień ani nie zastępują wymaganej zgody.\nWzór dobrowolny. Do TnB na adres z § 1. Odstępuję/odstępujemy od umowy dotyczącej … Data zawarcia/odbioru … Imię i nazwisko oraz adres konsumenta/konsumentów … Data … Podpis/y tylko na papierze …"
  ],
  [
    "Dostępność i pomoc",
    "Jeśli obsługa strony, koszyka lub publikacji cyfrowej sprawia Ci trudność, skontaktuj się z nami telefonicznie lub mailowo na dane z § 1. Opisz funkcję, trudność i preferowany sposób odpowiedzi. Nie musisz ujawniać diagnozy. Przy formalnej skardze dotyczącej dostępności podaj imię i nazwisko, adres do kontaktu, oznaczenie produktu lub usługi, niespełnione wymaganie i żądany sposób zapewnienia dostępności. Nie ogranicza to prawa do zwykłej reklamacji ani zawiadomienia właściwego organu."
  ]
],
  "polityka-prywatnosci": [
  [
    "Kto odpowiada za dane",
    "Administratorem danych użytkowników tatanabacznosci.pl jest {{firma}}. Adres — {{adres}}. Kontakt w sprawach prywatności i realizacji praw — {{kontakt}}.\nW tej polityce „my” oznacza administratora. Dane otrzymujemy od Ciebie, z Twojego urządzenia, od operatorów logowania, płatności i dostawy, a w razie zgłoszeń także od innych użytkowników. Zakres zależy od funkcji, z której korzystasz."
  ],
  [
    "Przeglądanie serwisu i ochrona kont",
    "Gdy otwierasz stronę, przetwarzamy adres IP, czas i adres żądania, informacje o przeglądarce, urządzeniu i błędach. Dostarczamy usługę na Twoje żądanie (art. 6 ust. 1 lit. b RODO). Zabezpieczenie systemu, wykrywanie nadużyć i wyjaśnianie błędów to nasz prawnie uzasadniony interes (lit. f).\nLogi techniczne przechowujemy do ich cyklicznego nadpisania po zakończeniu okresu potrzebnego do wykrycia i wyjaśnienia błędów. Wpisy dotyczące incydentów możemy zachować do wyjaśnienia sprawy i upływu terminu roszczeń."
  ],
  [
    "Konto Moje TnB",
    "Do rejestracji, logowania, odzyskania dostępu i prowadzenia konta używamy e-maila, identyfikatora, nazwy profilu, danych uwierzytelnienia i potwierdzenia sesji. Przy logowaniu zewnętrznym, jeżeli je wybierzesz, otrzymujemy identyfikator i udostępnione dane profilu od dostawcy. Kodów jednorazowych nie przekazuj nikomu.\nKalendarz, zakupy, zapisane materiały, preferencje i historia odsłuchu służą realizacji wybranych funkcji (art. 6 ust. 1 lit. b). Przechowujemy je do usunięcia wpisu albo zakończenia umowy konta, z wyjątkami dla rozliczeń, bezpieczeństwa i roszczeń."
  ],
  [
    "Kontakt i zgłoszenia",
    "Używamy danych kontaktowych, treści i załączników, by odpowiedzieć na pytanie o umowę lub ją wykonać (art. 6 ust. 1 lit. b), spełnić obowiązki np. reklamacyjne (lit. c) lub prowadzić pozostałą korespondencję w uzasadnionym interesie obsługi zgłoszeń (lit. f). Przechowujemy je do zakończenia sprawy, dalej tylko w wymaganym zakresie.\nPola oznaczone jako wymagane są potrzebne do konkretnej usługi lub do wykonania obowiązku prawnego. Bez nich możemy nie zrealizować zgłoszenia, zakupu lub wystawienia dokumentu. Pozostałe informacje możesz pominąć."
  ],
  [
    "Biblioteka, Sklep i płatności",
    "Do przyjęcia zamówienia, udostępnienia pliku, wysyłki i zwrotu używamy danych nabywcy, e-maila, koszyka, numeru zamówienia, statusu i identyfikatora płatności, a w zależności od dostawy telefonu, adresu lub punktu odbioru i numeru przesyłki (art. 6 ust. 1 lit. b). Od banku lub operatora otrzymujemy informacje o wpłacie, od przewoźnika o dostawie. Nie wysyłaj nam haseł bankowych ani kodów BLIK.\nPrzy materiałach oznaczonych indywidualnie identyfikator zamówienia lub e-mail może znaleźć się w kopii pliku, by ograniczyć nieuprawnione rozpowszechnianie (lit. f). Nie udostępniaj takiej kopii publicznie."
  ],
  [
    "Rozliczenia i okresy przechowywania",
    "Dane zamówienia przechowujemy przez realizację i okres zapewniania umówionego dostępu. Dane rozliczeniowe, w tym nazwę, adres i NIP, gdy potrzebny, przetwarzamy w celu wykonania obowiązków podatkowych i rachunkowych (art. 6 ust. 1 lit. c). Dokumentację podatkową przechowujemy do przedawnienia zobowiązania, zwykle 5 lat od końca roku, w którym upłynął termin zapłaty podatku. Zawieszenie lub przerwanie biegu terminu może wydłużyć ten okres.\nDowody związane z dochodzeniem lub obroną roszczeń zachowujemy w granicach uzasadnionego interesu (lit. f) do przedawnienia konkretnego roszczenia lub zakończenia postępowania i wykonania rozstrzygnięcia."
  ],
  [
    "Rozmowy indywidualne i wydarzenia",
    "Imię, e-mail, identyfikator konta, termin, status rezerwacji i wybrane wydarzenie służą obsłudze zapisu, przypomnieniu, udostępnieniu linku Zoom i zmianom organizacyjnym (art. 6 ust. 1 lit. b). Przechowujemy je przez organizację spotkania i obsługę zgłoszeń, a historię w koncie zgodnie z pkt 3.\nZoom może otrzymać nazwę uczestnika, adres IP, dane urządzenia oraz głos i obraz po włączeniu mikrofonu lub kamery. Inni uczestnicy mogą je widzieć lub słyszeć. Nie wpisuj danych o zdrowiu, wierze ani życiu intymnym w opisie rezerwacji. Ewentualne nagranie wymaga osobnej informacji o celu, podstawie, dostępie i czasie przechowywania."
  ],
  [
    "Premiera, newsletter i push",
    "Do powiadomienia o starcie i osobno do newslettera używamy e-maila i podanego imienia za Twoją zgodą (art. 6 ust. 1 lit. a RODO i art. 398 Prawa komunikacji elektronicznej w zakresie marketingu). Dane zapisu na premierę wykorzystujemy do wysłania powiadomienia lub cofnięcia zgody, a przy newsletterze do wypisania lub zakończenia usługi. Napisz do nas albo użyj linku rezygnacji.\nPo włączeniu push korzystamy z adresu subskrypcji i kluczy urządzenia do jej wyłączenia lub wygaśnięcia (lit. a). Wyciszenie wstrzymuje alerty. Cofnięcie uprawnień jest dostępne w przeglądarce. Statusy zamówień i przypomnienia organizacyjne wynikają z umowy (lit. b)."
  ],
  [
    "Społeczność, artykuły i podcasty",
    "Publikowanie wpisów, reakcji i ocen realizujemy na Twoje żądanie (art. 6 ust. 1 lit. b). Przy opinii gościa o podcaście pobieramy imię, nazwisko i e-mail do obsługi publikacji (lit. b) i ochrony przed nadużyciami (lit. f). Publiczne są treść, podpis, ocena i powiązane dane widoczne w profilu publicznym. Adresu e-mail z formularza nie publikujemy. Publiczne treści mogą być kopiowane i indeksowane.\nDo czasu usunięcia wpisu lub zakończenia jego udostępniania przechowujemy treść i dane potrzebne do jej przypisania. W sprawie usunięcia lub anonimizacji skontaktuj się z nami. Nie wpisuj cudzych danych ani wrażliwych szczegółów o dzieciach."
  ],
  [
    "Moderacja i obowiązki prawne",
    "Zgłoszenie może zawierać dane zgłaszającego, link, treść, dowody, dane wskazanego autora oraz historię decyzji. Przetwarzamy je w celu rozpatrzenia zgłoszenia, uzasadnienia decyzji i realizacji obowiązków z aktu o usługach cyfrowych w odpowiednim zakresie (art. 6 ust. 1 lit. c RODO) oraz ochrony społeczności, zapobiegania nadużyciom i obsługi odwołań (lit. f).\nDane zachowujemy do rozstrzygnięcia sprawy i upływu okresu odwołania, a niezbędne dowody dłużej w zakresie pkt 6. Nie ujawniamy tożsamości zgłaszającego bez podstawy prawnej."
  ],
  [
    "Wyszukiwanie i narzędzia AI",
    "Wyszukiwarka używa zapytania do dopasowania treści (art. 6 ust. 1 lit. b). Nie podawaj imion, danych o zdrowiu ani innych informacji pozwalających zidentyfikować osobę. Do samego dopasowania potrzebujemy tekstu przez czas obsługi zapytania. Dane techniczne opisuje pkt 2.\nNarzędzia redakcyjne AI mogą przetwarzać materiały wprowadzone przez redakcję. Przed przekazaniem identyfikowalnych treści społeczności do odrębnej analizy przedstawimy jej zasady i poprosimy o osobną zgodę. Odmowa nie ogranicza podstawowych funkcji. Dopasowanie materiałów nie wywołuje skutków prawnych. Nie podejmujemy wyłącznie automatycznych decyzji wywołujących takie lub podobnie istotne skutki."
  ],
  [
    "Komu przekazujemy dane",
    "W niezbędnym zakresie z danych korzystają osoby upoważnione oraz dostawcy hostingu, bazy danych, uwierzytelniania i przechowywania plików (w tym Cyber_Folks i Supabase), poczty, obsługi technicznej, powiadomień i spotkań (Zoom). Przy zakupach odbiorcami mogą być banki, wybrani operatorzy płatności, firmy kurierskie, punkty odbioru, księgowość i doradcy. Dane przekazujemy uprawnionym organom, jeżeli wymagają tego przepisy.\nPodmioty przetwarzające działają na nasze zlecenie. Banki, przewoźnicy i dostawcy zewnętrznych usług mogą też odpowiadać samodzielnie za przetwarzanie do własnych celów."
  ],
  [
    "Cookies i pamięć urządzenia",
    "Pliki cookies, pamięć lokalna i podobne technologie służą m.in. sesji, bezpieczeństwu, koszykowi i zapamiętaniu decyzji o zgodach. Bez zgody stosujemy je tylko w zakresie koniecznym do transmisji lub usługi wyraźnie przez Ciebie żądanej. Dostęp do urządzenia reguluje art. 399 Prawa komunikacji elektronicznej. Podstawy przetwarzania danych opisują pkt 2–3 i 5.\nFunkcje opcjonalne, np. zewnętrzne multimedia, dodatkowa personalizacja, analityka lub marketing, jeżeli są włączone, wymagają uprzedniej zgody (art. 6 ust. 1 lit. a). Możesz odmówić, zmienić ustawienia cookies i usunąć dane w przeglądarce. Blokada niezbędnej pamięci może wyłączyć koszyk lub logowanie."
  ],
  [
    "Treści zewnętrzne i transfery",
    "Po włączeniu osadzonego odtwarzacza lub wpisu np. YouTube lub Instagram jego dostawca może otrzymać adres IP, identyfikatory, dane przeglądarki i adres strony. Link przenoszący do obcego serwisu podlega zasadom tego serwisu po przejściu. Dostawców, cele i czas działania pamięci urządzenia opisujemy w polityce cookies.\nKorzystanie z dostawców międzynarodowych może oznaczać dostęp spoza EOG, w tym z USA. Przy transferze stosujemy decyzję Komisji Europejskiej o odpowiednim poziomie ochrony, dla USA tylko w zakresie objętym aktualną certyfikacją odbiorcy, albo standardowe klauzule umowne po ocenie transferu i zastosowaniu koniecznych dodatkowych zabezpieczeń. Informacje i kopię zabezpieczeń uzyskasz przez kontakt z pkt 1."
  ],
  [
    "Twoje prawa i sprzeciw",
    "Możesz żądać dostępu i kopii danych, sprostowania, usunięcia i ograniczenia przetwarzania. Przy zautomatyzowanym przetwarzaniu na podstawie umowy lub zgody możesz przenieść dostarczone nam dane. Prawa te podlegają warunkom RODO. Zgodę cofniesz w każdej chwili bez wpływu na zgodność wcześniejszego działania z prawem.\nMasz prawo wnieść sprzeciw z przyczyn związanych z Twoją szczególną sytuacją wobec przetwarzania na podstawie uzasadnionego interesu. Zaprzestaniemy go, chyba że wykażemy nadrzędne, ważne podstawy lub potrzebę ustalenia, dochodzenia albo obrony roszczeń. Wobec marketingu bezpośredniego, w tym związanego z nim profilowania, sprzeciw jest bezwarunkowy."
  ],
  [
    "Jak skorzystać z praw",
    "Napisz na adres z pkt 1. Przy uzasadnionych wątpliwościach poprosimy o dodatkowe informacje potrzebne do potwierdzenia tożsamości. Odpowiemy bez zbędnej zwłoki, najpóźniej w ciągu miesiąca. Przy złożonym wniosku lub dużej liczbie żądań termin możemy wydłużyć o dwa miesiące, informując w pierwszym miesiącu o przyczynie. Możesz wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych (uodo.gov.pl).\nNiezbędny dowód udzielenia lub cofnięcia zgody zachowujemy dla rozliczalności (art. 6 ust. 1 lit. c w zw. z art. 5 ust. 2 i art. 7 ust. 1 RODO) przez czas wymagany do jej wykazania. O istotnych zmianach poinformujemy przed ich zastosowaniem, a gdy potrzebna będzie nowa zgoda, poprosimy o nią osobno."
  ]
]
};

export function legalIdentity(s: PublicPlatformSettings, cart?: Pick<Catalog,"seller"|"active">) {
  const clean = (x?:string|null) => (x ?? "").trim().replace(/\s+/g," ");
  const name=clean(s.company_legal_name), form=clean(s.company_legal_form), nip=clean(s.company_nip);
  const street=clean(s.company_address_street), zip=clean(s.company_address_postal);
  const city=clean(s.company_address_city), country=clean(s.company_address_country);
  const email=clean(s.contact_email), phone=clean(s.contact_phone);
  const krs=clean(s.company_krs), regon=clean(s.company_regon);
  const issues = [
    !name && "pełna nazwa", !form && "forma prawna", !street && "ulica i numer",
    !/^\d{2}-\d{3}$/.test(zip) && "kod pocztowy 00-000", !city && "miejscowość", !country && "kraj",
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && "e-mail",
    !/^\+?\d{7,15}$/.test(phone.replace(/[ ()-]/g,"")) && "telefon",
    nip && !/^\d{10}$/.test(nip) && "NIP (10 cyfr)",
    krs && !/^\d{10}$/.test(krs) && "KRS (10 cyfr)",
    regon && !/^(\d{9}|\d{14})$/.test(regon) && "REGON (9 lub 14 cyfr)"
  ].filter(Boolean);
  if(issues.length) throw Error("Ustawienia platformy — popraw pola: "+issues.join(", "));
  const base=street+", "+zip+" "+city;
  const adres=base+", "+country;
  if(cart?.active) {
    const m=cart.seller;
    const norm=(x:string)=>clean(x).toLowerCase().replace(/[,\s]+/g," ").trim();
    if(!m) throw Error("Brak danych sprzedawcy w aktywnym koszyku.");
    const conflicts=[norm(name)!==norm(m.name)&&"nazwa",nip!==clean(m.nip)&&"NIP",
      ![norm(adres),norm(base)].includes(norm(m.address))&&"adres",
      norm(email)!==norm(m.email)&&"e-mail"].filter(Boolean);
    if(conflicts.length) throw Error("Uzgodnij dane firmy z ustawieniami sprzedaży: "+conflicts.join(", "));
  }
  return {firma:[name,form,nip&&"NIP "+nip,krs&&"KRS "+krs,regon&&"REGON "+regon].filter(Boolean).join(", "),
    adres,kontakt:email+", tel. "+phone};
}

export function renderLegal(key:keyof typeof templates, values:ReturnType<typeof legalIdentity>) {
  return templates[key].map(([heading,body],i)=>({
    heading:(key==="regulamin"?"§ ":"")+(i+1)+". "+heading,
    body:body.replace(/{{(firma|adres|kontakt)}}/g,(_,k:keyof typeof values)=>values[k])
  }));
}
