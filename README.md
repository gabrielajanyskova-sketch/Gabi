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
