# CompareIt

Matricea preferințelor pentru alegerea apartamentului: comparație între
apartamente introduse manual, cu note ponderate și regula compromisului de
maximum 100 €/lună.

- Site static (HTML/CSS/JS, fără build), optimizat pentru telefon.
- Datele se salvează în browser (localStorage), fără cont.
- Note manuale 1–5: poziție 30%, mp 30%, parcare 20%, balcon/terasă 10%,
  etaj 10%.
- Câștigătorul e apartamentul cu nota cea mai mare, dacă rata lui e cu cel
  mult 100 €/lună peste cel mai ieftin; altfel câștigă cel mai ieftin.
- Tab-uri: Comparație, Financiar, Clasament, Adaugă (adăugare/editare/ștergere).

Publicat pe Cloudflare Pages, cu `public/` ca folder de output; orice push pe
`main` redeclansează deploy-ul automat.
