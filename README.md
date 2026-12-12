# GABI – Get Ahead, Be Informed

Buď o krok napřed a měj přehled.

Český rodinný organizér (vývojová verze 0.14). Přehled povinností, domácí úkoly, rodinný kalendář, nákupní seznam a pomoc s nepřítomností dítěte.

## Co je funkční v prototypu
- úkoly, jejich úpravy a stavy nevyřízeno / po termínu / vyřešeno;
- kalendář s exportem ICS a otevřením připravené události v externím kalendáři;
- domácí úkoly, nákupní seznam, profily členů rodiny;
- ruční postup pro omluvení a odhlášení oběda;
- volitelné ukládání plánu v původním privátním hostingu (D1 + identita přihlášeného uživatele);
- připravené serverové čtení textu a fotek, vyžadující konfiguraci OpenAI API.

## Lokální prohlídka rozhraní
Pro samotné rozhraní není potřebný žádný klíč ani instalace závislostí. Z kořene repozitáře spusť například:

```sh
python3 -m http.server 8080 --directory public
```

Otevři http://localhost:8080/planner.html. Lokální prohlídka používá pouze ukázková data a ukládání v prohlížeči. Serverová API zde nejsou dostupná.

## Zdrojový kód serveru
- `public/planner.html` – rozhraní GABI
- `app/api/plan/route.ts` – čtení a ukládání plánu s revizemi
- `app/api/analyze/route.ts` – zpracování textu nebo fotografie přes API
- `db/` a `drizzle/` – databázové schéma a migrace

Server původně používá Vinext, Cloudflare D1 a identitu z privátního hostingu ChatGPT Sites. Identifikátor konkrétního hostingu není součástí tohoto repozitáře. **Samostatné produkční nasazení vyžaduje vlastní přihlašování, ověřování oprávnění, konfiguraci databáze a tajné proměnné.** Pouhé zveřejnění zdrojů neaktivuje cloudové služby.

Nikdy neukládej do Gitu klíče, účty, rodinné záznamy ani export databáze. `OPENAI_API_KEY` smí být pouze v serverové konfiguraci.

## Plán dalšího vývoje
- registrace rodičů a sdílený rodinný účet;
- bezpečná izolace rodinných dat;
- e-mailový příjem a skutečná upozornění;
- AI po bezpečném nakonfigurování klíče;
- ověřené integrace školních systémů a on-line supermarketů;
- testy, ochrana osobních údajů a nasazení pro platící zákazníky.

Přímé napojení na školy, nákupní košíky, poštu a automatická upozornění zatím není funkční. Nejde o hotový placený produkt.

## Vlastní Cloudflare Workers + D1 (uzavřená beta)
Samostatný Worker v `cloudflare/index.mjs` používá D1 a ověřuje podepsané Cloudflare Access JWT; bez správné konfigurace a přihlášení odmítá přístup. Každý účet má svůj plán a oddělené lokální úložiště. Veřejná registrace a sdílení mezi různými účty zatím nejsou hotové.

1. V Cloudflare vytvoř D1 databázi `gabi`, ideálně v jurisdikci EU.
2. Zkopíruj `wrangler.example.jsonc` jako `wrangler.jsonc` a dosaď ID databáze (ne API token).
3. S nainstalovaným Wranglerem aplikuj migraci: `npx wrangler d1 migrations apply gabi --remote`.
4. Nasaď Worker: `npx wrangler deploy`. Před konfigurací Access vrací Worker 401.
5. U tohoto Workera zapni Access pro produkční URL a povol pouze konkrétní testovací e-mailové adresy. Pro přihlašování e-mailem nakonfiguruj poskytovatele One-time PIN v Cloudflare Zero Trust.
6. V nastavení Workera přidej `ACCESS_ISSUER` (HTTPS adresa týmové domény Cloudflare Access, bez koncového lomítka) a `ACCESS_AUD` (Application Audience Tag aplikace Access). Nikdy nepoužívej hodnoty z neověřené hlavičky.
7. Volitelně nakonfiguruj `OPENAI_API_KEY` jako Worker Secret přímo v Cloudflare; neposílej klíč v chatu nebo do GitHubu. AI má pro betu denní limit 20 požadavků na účet.

Lokální automatické testy: `node --test cloudflare/tests/worker.test.mjs` (Node.js 22+ s podporou node:sqlite). Testy používají pouze dočasnou lokální databázi a simulovanou podepsanou identitu; pro skutečné nasazení je nutné samostatně otestovat Cloudflare Access a D1 s účtem testera. 

## Příjem školních e-mailů (připravený backend 0.14)

GABI má nyní oddělenou schránku pro každý ověřený uživatelský účet. Zprávy se přijímají pouze na náhodně vytvořenou adresu a uchovávají se nejvýše 14 dní (denní úklid). Maximálně 100 zpráv na účet, 2 MB na zprávu; eviduje se text a předmět, ne přílohy. Návrhy z AI vyžadují výslovné zapnutí, platí denní limit a nikdy automaticky neprovedou platbu, omluvenku ani změnu plánu. Odesílatele nelze považovat za důkaz pravosti zprávy.

**Dosud nenasazeno: vyžaduje vlastní doménu a aktivní Worker s Access/D1. Nepoužívej existující firemní e-mailovou doménu bez samostatného posouzení MX záznamů.**
1. Instaluj MIME parser: `npm ci --prefix cloudflare`.
2. Aplikuj migrace včetně `0002_inbox.sql` na vlastní D1. Nasaď Worker podle předchozího návodu.
3. Vyhraď vlastní doménu výhradně pro příjem GABI. Použij Cloudflare DNS a zapni Email Routing. Do `INBOX_DOMAIN` nastav přesný název této domény (malými písmeny), např. `inbox.example.test` je pouze nefunkční testovací příklad.
4. Nastav pravidlo catch-all **jen pro tuto vyhrazenou doménu** směrované na GABI Worker (email handler). Neznámé adresy Worker odmítne. Zkontroluj skutečné doručení pomocí neosobní testovací zprávy.
5. V přihlášené GABI → Propojení → Schránka GABI vytvoř svou unikátní adresu. V Email.cz nastav pravidlo přeposílající kopie jen od vybraných školních odesílatelů. Ne celé pošty.
6. Vyzkoušej příjem a návrhy. AI je volitelná, zapíná se výslovně až po bezpečném nakonfigurování serverového klíče. Nikdy neposílej hesla do chatu ani do GitHubu.
7. Ověř zvlášť denní automatický úklid, dva oddělené testovací účty, vypnutí příjmu a skutečné doručení ze Seznamu.

Dokumentace: [Cloudflare Email Service](https://developers.cloudflare.com/email-service/get-started/route-emails/) · [Pravidla Email.cz](https://o-seznam.cz/napoveda/email/moznosti-nastaveni/pravidla-pro-zpracovani-zprav/nastaveni-pravidel/).
Test: `node --test cloudflare/tests/*.test.mjs` (používá SQLite, reálný MIME parser s testovacími e-maily a simulovanou AI).
