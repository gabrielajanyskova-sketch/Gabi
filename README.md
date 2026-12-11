# GABI – Get Ahead, Be Informed

Buď o krok napřed a měj přehled.

Český rodinný organizér (vývojová verze 0.10). Přehled povinností, domácí úkoly, rodinný kalendář, nákupní seznam a pomoc s nepřítomností dítěte.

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
