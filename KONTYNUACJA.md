# Notatki do dalszej pracy

- `printer.js` – sterownik Bluetooth. Głowica ma 1648 punktów (206 bajtów na wiersz). **Szerszy obraz zawiesza drukarkę.**
- `imaging.js` – czerń i biel, wykrywanie etykiet na kartce, wiersze dla głowicy, linijka do wyrównania.
- `app.js` – ekran, narzędzia, drukowanie. `sw.js` – praca bez internetu (po zmianie plików w `vendor` podnieś numer `V`).
- Papiery użytkownika: A4 pojedyncze kartki (rodzaj 3, po każdej drukarka jest pusta i aplikacja prosi o następną), A4 z rolki (rodzaj 1, odrywa sam), naklejki 10 × 15 cm i 58 × 43 mm na rolkach z przerwami (rodzaj 3, tak samo jak perforowany papier w sterowniku producenta). Bez pytania o rodzaj papieru.
- Przy każdej zmianie podnieś numer `?v=` w `index.html`, `app.js` i `imaging.js` oraz `V` w `sw.js`.
- Protokół: github.com/gueritta/fichero-protocol-re oraz github.com/Dilaaw/fichero-desktop (MIT).
- Testy z udawaną drukarką są w `testy/`. Zakładają układ folderów `app/` i `test/`.

## Stan na 30.12.2026
- Sprawdzone tylko na udawanej drukarce. Do sprawdzenia na prawdziwej: wysuw naklejek (rodzaj 2), wyrównanie do papieru, druk z iPhone'a przez beacio.
- iPhone: ikona na ekranie musi być dodana z wyłączonym „Otwórz jako aplikację internetową”, inaczej nie ma Bluetooth.

## Rolka A4 (zmierzone na drukarce 30.12.2026)
- Druk z iPhone'a w Safari przez beacio działa.
- Drukarka przed każdym drukiem sama cofa papier. Przy 2376 wierszach kartka miała 27 cm zamiast 29,7, a treść zaczynała się ok. 2,5 mm od krawędzi. Stąd: cofnięcie 27 mm, `LEAD` 2,5 mm, `TEETH` 29,5 mm (te dwie liczby odczytane ze zdjęcia, dokładność ok. 1 mm).
- Pierwsza kartka po włożeniu rolki jest dłuższa o papier, który wystawał.
- Tryby: całe A4 (domyślny) albo 1–5 cm za treścią. Po każdej stronie aplikacja czeka na oderwanie. Poprawka z pomiaru: „Kartka nie ma 29,7 cm? Popraw” (`c.fix`).
- Do obserwacji: blade cienie pod literami na pierwszej kartce, na drugiej prawie niewidoczne. Przyczyna nieznana.
