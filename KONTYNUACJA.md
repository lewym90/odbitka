# Notatki do dalszej pracy

- `printer.js` – sterownik Bluetooth. Głowica ma 1648 punktów (206 bajtów na wiersz). **Szerszy obraz zawiesza drukarkę.**
- `imaging.js` – czerń i biel, wykrywanie etykiet na kartce, wiersze dla głowicy, linijka do wyrównania.
- `app.js` – ekran, narzędzia, drukowanie. `sw.js` – praca bez internetu (po zmianie plików w `vendor` podnieś numer `V`).
- Papiery użytkownika: A4 pojedyncze kartki (rodzaj 3, po każdej drukarka jest pusta i aplikacja prosi o następną), A4 z rolki (rodzaj 1, odrywa sam), naklejki 10 × 15 cm i 58 × 43 mm na rolkach z przerwami (rodzaj 2). Bez pytania o rodzaj papieru.
- Przy każdej zmianie podnieś numer `?v=` w `index.html`, `app.js` i `imaging.js` oraz `V` w `sw.js`.
- Protokół: github.com/gueritta/fichero-protocol-re oraz github.com/Dilaaw/fichero-desktop (MIT).
- Testy z udawaną drukarką są w `testy/`. Zakładają układ folderów `app/` i `test/`.

## Stan na 30.12.2026
- Sprawdzone tylko na udawanej drukarce. Do sprawdzenia na prawdziwej: wysuw naklejek (rodzaj 2), wyrównanie do papieru, druk z iPhone'a przez beacio.
- iPhone: ikona na ekranie musi być dodana z wyłączonym „Otwórz jako aplikację internetową”, inaczej nie ma Bluetooth.

## Rolka A4
- Ząbki do odrywania są 2 cm (160 wierszy) za głowicą. Ta liczba pochodzi z projektu fichero-desktop, na drukarce użytkownika jeszcze niezmierzona. Poprawka: ustawienia papieru, „Odrywanie dalej”.
- Użytkownik wybiera: odrywanie 1–5 cm za treścią albo całe A4 (równo 297 mm). Po każdej stronie aplikacja czeka na oderwanie.
- 30.12.2026: druk z iPhone'a działa. Dwie kartki z rolki wyszły 35,2 cm i 27 cm; nie wiadomo jeszcze, przy którym ustawieniu. Od wersji 5 rolka domyślnie daje całe A4, a długość poprawia się w ustawieniach („Kartka nie ma 29,7 cm? Popraw”).
