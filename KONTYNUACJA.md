# Notatki do dalszej pracy

- `printer.js` – sterownik Bluetooth. Głowica ma 1648 punktów (206 bajtów na wiersz). **Szerszy obraz zawiesza drukarkę.**
- `imaging.js` – czerń i biel, wykrywanie etykiet na kartce, wiersze dla głowicy, linijka do wyrównania.
- `app.js` – ekran, narzędzia, drukowanie. `sw.js` – praca bez internetu (po zmianie plików w `vendor` podnieś numer `V`).
- Papiery użytkownika: A4 składany w Z, kartki połączone perforacją z podłużnym wycięciem (rodzaj 3, idą ciągiem, o następną aplikacja prosi dopiero, gdy papier się skończy), A4 z rolki (rodzaj 1, odrywa sam), naklejki 10 × 15 cm i 58 × 43 mm na rolkach z przerwami (rodzaj 3, tak samo jak perforowany papier w sterowniku producenta). Bez pytania o rodzaj papieru.
- Przy każdej zmianie podnieś numer `?v=` w `index.html`, `app.js` i `imaging.js` oraz `V` w `sw.js`.
- Protokół: github.com/gueritta/fichero-protocol-re oraz github.com/Dilaaw/fichero-desktop (MIT).
- Testy z udawaną drukarką są w `testy/`. Zakładają układ folderów `app/` i `test/`.

## Stan na 30.12.2026
- Sprawdzone tylko na udawanej drukarce. Do sprawdzenia na prawdziwej: wysuw naklejek (rodzaj 2), wyrównanie do papieru, druk z iPhone'a przez beacio.
- iPhone: ikona na ekranie musi być dodana z wyłączonym „Otwórz jako aplikację internetową”, inaczej nie ma Bluetooth.

## Pełne A4 (rolka i kartka)
- Zasada użytkownika: wydruk ma być dokładnie jak dokument, marginesów nie zmienia ani drukarka, ani aplikacja. `testy/run4.py plik.pdf` porównuje obraz dla głowicy z PDF-em (30.12.2026: różnica do 0,13 mm).
- Druk z iPhone'a w Safari przez beacio działa. Drukarka przed drukiem cofa rolkę.
- Rolka: druk zaczyna się ok. 2,4 mm od krawędzi oderwanej na ząbkach (ze zdjęcia nałożonego na PDF), stąd `LEAD` = 20. Przed pierwszym drukiem aplikacja prosi o oderwanie tego, co wystaje, bo położenia krawędzi drukarka nie zgłasza.
- Koniec kartki: `EXTRA` = 0. Zdjęcia dawały długości ok. 31 i 30 cm przy 2376 wierszach, użytkownik zmierzył 35,2 i 27 cm. Sprzeczne, do rozstrzygnięcia podziałką próbną (ustawienia A4: „Wydrukuj podziałkę próbną”).
- Kartka: początek druku względem krawędzi niezmierzony, też do sprawdzenia podziałką.
- Za treścią: górny margines najwyżej 1 cm, 1–5 cm za treścią.
- Blade cienie pod literami na pierwszej kartce: przyczyna nieznana.
- Marginesy sprawdzone dla dokumentów z 10 mm i 3 mm: zgodne z plikiem (`LEAD` to tylko miejsce startu głowicy, nie margines). Treść bliżej niż 2–3 mm od krawędzi: aplikacja pyta, czy zmniejszyć o 3%, czy uciąć.

## Podziałki próbne z 30.12.2026 (wersja 8, obraz niespakowany)
- Wydruk był rozciągnięty w pionie: rolka nierówno, ok. +7%, składanka ok. +38% (na całą kartkę weszło 212 mm z 297). Do tego zdublowane kreski i blade cienie.
- Najpewniejsza przyczyna: strona miała 474 KB i dane przez Bluetooth nie nadążały za papierem. Od wersji 9 obraz idzie spakowany (`1F 10`, zlib z oknem 4 KB, tak jak w aplikacji producenta): 5–60 KB na stronę. **Na prawdziwej drukarce jeszcze niesprawdzone.** Zdjęcia mają stały wzór 8 × 8, bo rozpraszanie pakuje się tylko do ok. 330 KB.
- Podziałka drukuje rozmiar i czas wysyłki poprzedniego wydruku, żeby było widać, czy dane nadążają.
- Rolka: start ok. 1,9 mm od krawędzi, koniec na ząbkach, czyli `LEAD` = 20 i `EXTRA` = 0 się zgadzają. Składanka: start ok. 1,5–3 mm od krawędzi.
- Ząbki są ok. 11 mm za głowicą (tyle papieru zostało między oderwaniem a perforacją). Do sprawdzenia: gdzie staje perforacja po wydruku o właściwej długości.
- Przerwanie wydruku działa od następnej strony, bo ucięty obraz zawiesiłby drukarkę.
