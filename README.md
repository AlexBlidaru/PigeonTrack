# CompareIt

Matricea preferințelor pentru alegerea apartamentului: comparație între
apartamente introduse manual, cu note egale și regula compromisului de
maximum 100 €/lună.

- Site static (HTML/CSS/JS, fără build), optimizat pentru telefon.
- Datele se salvează online, în Cloudflare D1 (aceeași bază ca vechiul
  PigeonTrack, cheie separată `compareit_apartments_v1` în tabela `settings`),
  prin `functions/api/compareit.js`, fără cont: oricine are linkul vede aceleași
  apartamente. localStorage rămâne cache/fallback offline, iar datele locale
  existente se migrează automat online la prima deschidere.
- 7 criterii egale, fără ponderi: note manuale 1–5 pentru poziție,
  compartimentare, luminozitate, balcon/terasă, etaj și parcare, plus mp
  utili interior notați automat pe scară fixă (60 mp = 1, 65 = 2, 70 = 3,
  75 = 4, 80+ = 5). Nota totală e media celor 7.
- Câștigătorul e apartamentul cu nota cea mai mare, dacă rata lui e cu cel
  mult 100 €/lună peste cel mai ieftin; altfel câștigă cel mai ieftin.
- Tab-uri: Comparație, Financiar, Clasament, Adaugă (adăugare/editare/ștergere).

Publicat pe Cloudflare Pages, cu `public/` ca folder de output; orice push pe
`main` redeclansează deploy-ul automat.
