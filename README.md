# Blokų grandinių technologijos, 4 užduotis

## Problema

Pirkėjas nenori mokėti iš anksto, pardavėjas nenori siųsti prekės be apmokėjimo. `Shop` sutartis veikia kaip tarpininkas (escrow): laiko pirkėjo pinigus, kol pirkėjas patvirtina gavimą, ir pagal viešas, nekeičiamas taisykles juos išmoka pardavėjui arba grąžina pirkėjui.

## Dalyviai ir teisės

| Dalyvis    | Kas tai                                                                                            | Ką gali daryti                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Pardavėjas | paskyra, įdiegusi sutartį (vienas visai sutarčiai)                                                 | patvirtinti užsakymą ir paskirti kurjerį, užbaigti po termino, atsiimti pinigus              |
| Pirkėjas   | bet kuri paskyra (ne pardavėjas), sumokėjusi tikslią kainą; kiekvienas užsakymas turi savo pirkėją | pirkti, atšaukti iki patvirtinimo, patvirtinti gavimą, atgauti pinigus po pristatymo termino |
| Kurjeris   | paskiria pardavėjas kiekvienam užsakymui atskirai                                                  | pažymėti pristatymą iki termino                                                              |

Teisės tikrinamos pagal konkretų užsakymą: vieno užsakymo pirkėjas ar kurjeris negali valdyti kito.

## Būsenos ir taisyklės

Kiekviena funkcija (išskyrus `buy`) gauna `orderId`. Būsena saugoma kiekvienam užsakymui atskirai.

| Funkcija                                                      | Kas kviečia                      | Būsena prieš → po                                        |
| ------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------- |
| `constructor(itemName, price, deliveryPeriod, confirmPeriod)` | pardavėjas                       | užsakymų: 0                                              |
| `buy()`                                                       | ne pardavėjas                    | naujas užsakymas → `Paid` (grąžina `orderId`)            |
| `cancel(orderId)`                                             | pirkėjas                         | `Paid` → `Cancelled`                                     |
| `confirmOrder(orderId, courier)`                              | pardavėjas                       | `Paid` → `Confirmed` (nustatomas `deliveryDeadline`)     |
| `markDelivered(orderId)`                                      | kurjeris, iki `deliveryDeadline` | `Confirmed` → `Delivered` (nustatomas `confirmDeadline`) |
| `refundAfterDeadline(orderId)`                                | pirkėjas, po `deliveryDeadline`  | `Confirmed` → `Refunded`                                 |
| `confirmReceived(orderId)`                                    | pirkėjas                         | `Delivered` → `Completed`                                |
| `completeAfterTimeout(orderId)`                               | pardavėjas, po `confirmDeadline` | `Delivered` → `Completed`                                |
| `withdraw(orderId)`                                           | pardavėjas                       | `Completed` (`paidOut = true`)                           |

Galutinės būsenos: `Completed`, `Cancelled`, `Refunded`. Neleistinas veiksmas atmetamas su `require` žinute (`Only seller`, `Wrong state`, `Wrong amount` ir kt.), būsena ir lėšos nepasikeičia.

## Išplėtimas

**1. Terminai.** Pardavėjas diegdamas nustato `deliveryPeriod` ir `confirmPeriod` (sekundėmis).

- Jei kurjeris nepristato iki `deliveryDeadline`, pirkėjas atgauna pinigus (`refundAfterDeadline`), o vėlesnis `markDelivered` atmetamas.
- Jei pirkėjas nepatvirtina gavimo iki `confirmDeadline`, pardavėjas užbaigia užsakymą pats (`completeAfterTimeout`) ir gali atsiimti pinigus.

Taip pinigai nebeužstringa sutartyje, jei kuri nors šalis neatlieka veiksmo.

**2. Keli užsakymai.** Viena sutartis yra viena prekė, bet ją galima pirkti daug kartų. Kiekvienas `buy()` prideda naują `struct Order` (pirkėjas, kurjeris, būsena, `paidOut`, terminai) į masyvą `Order[] orders`, o jo indeksas yra `orderId`.

- Būsenos `Created` nebėra: užsakymas atsiranda tik sumokėjus, todėl iškart yra `Paid`.

## Sekų diagrama

![Sekų diagrama](images/sDiagram.drawio.png)

Diagrama rodo vieno užsakymo (`orderId = 0`) eigą:

1. Pardavėjas įdiegia sutartį su preke, kaina ir terminų trukmėmis.
2. Pirkėjas sumoka 1 ETH, sukuriamas užsakymas, pinigai lieka sutartyje (`Paid`).
3. Kol užsakymas nepatvirtintas, pirkėjas gali `cancel(orderId)` ir atgauti pinigus (`Cancelled`).
4. Pardavėjas patvirtina ir paskiria kurjerį (`Confirmed`). Jei kurjeris nespėja iki termino, pirkėjas atgauna pinigus (`Refunded`).
5. Kurjeris pažymi pristatymą (`Delivered`).
6. Pirkėjas patvirtina gavimą, arba po termino užbaigia pardavėjas (`Completed`). Pardavėjas atsiima 1 ETH (`withdraw`).

## Ką užtikrina sutartis ir ribos

Užtikrina: veiksmus atlieka tik teisę turintis dalyvis, tik nustatyta tvarka ir laiku; kiekvieno užsakymo mokėjimas išmokamas vieną kartą ir tik vienai šaliai; ETH siunčiamas po būsenos pakeitimo.

Ribos:

- sutartis negali patikrinti fizinio pristatymo, ji pasitiki kurjerio ir pirkėjo patvirtinimais;
- viena prekė su fiksuota kaina, kiekis neribojamas;
- `getOrders()` grąžina visą masyvą, todėl labai daug užsakymų būtų lėta skaityti;
- pristatytos, bet netinkamos prekės ginčo nėra: jei pirkėjas nepatvirtina, po termino pinigus gauna pardavėjas;
- užsakymų duomenys blokų grandinėje vieši; DApp sąraše „Mano užsakymai“ svetimus užsakymus tik paslepia.

## Testai

`test/Shop.js`, rezultatas `46 passing` (v0.2: 35). Tikrinama:

- sėkminga eiga, dalyvių teisės, netinkami duomenys (suma, kurjerio adresas, neegzistuojantis `orderId`);
- veiksmų tvarka ir pakartojimai (dvigubas patvirtinimas, dvigubas išmokėjimas), atšaukimas;
- terminai;
- keli užsakymai (nuoseklūs ID, nepriklausomumas, teisės pagal užsakymą, atskiri terminai);
- v0.3: kiekvieno dalyvio bandymai atlikti kitų rolių veiksmus, gas pakeitimų teisingumas ir lygiai termino sekundė.

Po atmestų veiksmų tikrinama, kad būsena ir balansas nepasikeitė.

## Paleidimas

```bash
npm install
npm test          # testai
npm run node      # 1 terminalas: vietinis tinklas
npm run deploy    # 2 terminalas: sutarties diegimas
npm run web       # 2 terminalas: DApp adresu http://127.0.0.1:5173
npm run gas       # gas matavimas (laikinas tinklas, node nereikia)
```

Versijos: Node.js 22, Hardhat 3.23, Solidity 0.8.39, ethers 6.17.

MetaMask: pridėti tinklą RPC `http://127.0.0.1:8545`, chain ID `31337`, valiuta `ETH`, ir importuoti Hardhat paskyras iš `npm run node` išvesties: #0 pardavėjas, #1 pirkėjas, #2 kurjeris (vieši testiniai raktai, tik vietiniam tinklui). Perkrovus `npm run node`, reikia vėl paleisti `npm run deploy`, o MetaMask paskyroms paspausti _Delete activity and nonce data_.

Frontendas sutarties adresą, tinklą ir ABI gauna iš `public/deployment.json`, kurį sukuria `npm run deploy` arba `npm run deploy:sepolia`. Duomenys skaitomi per jame nurodytą RPC, transakcijos siunčiamos per MetaMask.

## DApp

| Mygtukas                       | Kas mato                            | Sutarties funkcija               |
| ------------------------------ | ----------------------------------- | -------------------------------- |
| Pirkti                         | ne pardavėjas                       | `buy()`                          |
| Atšaukti                       | pirkėjas, `Paid`                    | `cancel(orderId)`                |
| Kurjerio adresas + Patvirtinti | pardavėjas, `Paid`                  | `confirmOrder(orderId, courier)` |
| Pažymėti pristatytą            | kurjeris, `Confirmed`, iki termino  | `markDelivered(orderId)`         |
| Atgauti pinigus                | pirkėjas, `Confirmed`, po termino   | `refundAfterDeadline(orderId)`   |
| Patvirtinti gavimą             | pirkėjas, `Delivered`               | `confirmReceived(orderId)`       |
| Užbaigti po termino            | pardavėjas, `Delivered`, po termino | `completeAfterTimeout(orderId)`  |
| Atsiimti pinigus               | pardavėjas, `Completed`             | `withdraw(orderId)`              |

Sąsaja rodo prisijungusią paskyrą, tinklą ir užsakymų būsenas; kiekvienam užsakymui rodomi tik tai paskyrai leistini veiksmai. Transakcijos eiga matoma būsenos juostoje (laukiama patvirtinimo → išsiųsta → įvykdyta bloke N), klaidos rodomos suprantamai. Paskyros ar tinklo pakeitimas MetaMask atnaujina puslapį, o mažame ekrane turinys rodomas vienu stulpeliu.

### Rankinis patikrinimas

Su MetaMask patikrinta: visa eiga (pirkimas → patvirtinimas → pristatymas → gavimas → atsiėmimas), atšaukimas, grąžinimas po termino, paskyros pakeitimas, transakcijos atmetimas piniginėje, neteisingas kurjerio adresas, sutarties atmetimas (`Invalid courier`) ir netinkamas tinklas. Visi atvejai veikė kaip tikėtasi.

| Neprisijungus                        | Transakcijos patvirtinimas                   |
| ------------------------------------ | -------------------------------------------- |
| ![](images/vaizas-neprisijungus.png) | ![](images/pirkejas-laukia-patvirtinimo.png) |

| Atmesta piniginėje                | Sutarties klaida                         |
| --------------------------------- | ---------------------------------------- |
| ![](images/pirkejas-rejected.png) | ![](images/pirkejas-vietoj-kurjerio.png) |

| Kurjerio vaizdas            | Telefono vaizdas              |
| --------------------------- | ----------------------------- |
| ![](images/pristatymas.png) | ![](images/mobileVersion.png) |

## Sepolia

Sutartis įdiegta Sepolia testiniame tinkle: [Sutartis](https://sepolia.etherscan.io/address/0xef1d0209B7960DFDAf50f9A3cdB879BfB7335049) (kaina 0.001 ETH, terminai po 300 s, nes ETH gaunamas iš faucet, o transakcijos lėtesnės).

Per DApp ir MetaMask atlikta visa eiga su trimis atskiromis paskyromis (pardavėjas, pirkėjas, kurjeris): `Purchased` → `OrderConfirmed` → `Delivered` → `Received` → `Withdrawn`.

![](images/sepolia.png)

Diegimas:
```bash
npx hardhat keystore set SEPOLIA_PRIVATE_KEY   # pardavėjo raktas, saugomas užšifruotas, ne repozitorijoje
npm run deploy:sepolia # diegimas į Sepolia
```
`deploy.js` pagal tinklą parenka kainą, terminus ir RPC, o į `deployment.json` įrašo `chainId` ir diegimo bloką. Frontendas tinklą atpažįsta pagal `deployment.chainId`.

## DI peržiūra (v0.3)

Įrankis: Claude Opus 5.5 (claude.ai), 2026-12-09. Palyginimo bazė: žyma `v0.2`.

Kryptys: **gas optimizavimas** ir **teisių tikrinimas**. Pagrindinės užklausos:

1. „Kokiomis kryptimis galima tobulinti mano projektą? Duok daugiau krypčių, iš kurių galėčiau rinktis." – DI pasiūlė sutarties saugumą, teisių tikrinimą, ribinius atvejus, gas optimizavimą, testų padengimą, DApp klaidų apdorojimą, kodo struktūrą ir kt.
2. „Papasakok plačiau apie gas optimizavimą ir testų padengimą." – DI paaiškino storage langelių kainą, `struct` suspaudimą, custom errors ir padengimo ataskaitą.
3. „Renkuosi gas optimizavimą ir teisių tikrinimą. Ką siūlai patobulinti?" – DI pateikė konkrečius pasiūlymus (lentelė žemiau); custom errors ir optimizatorių aptarėme ir nusprendėme nenaudoti.
4. „Kokių testų reikia teisių tikrinimui?" – DI palygino su esamais testais ir pasiūlė 8 trūkstamas kitų dalyvių kombinacijas bei 3 gas pakeitimų patikras.

| DI pasiūlymas                                                           | Sprendimas  | Kodėl                                                                                         |
| ----------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `struct Order` terminai `uint64` šalia adresų (4 storage langeliai → 2) | **priimta** | `confirmOrder` ir `markDelivered` nebekuria naujų langelių                                    |
| `buy()` naudoti `orders.push()` ir įrašyti tik `buyer`                  | **priimta** | naujas elementas jau nulinis, `State.Paid = 0`                                                |
| terminą laikyti lokaliame kintamajame įvykiui                           | **priimta** | nebereikia vėl skaityti iš storage                                                            |
| custom errors vietoj `require` tekstų                                   | **atmesta** | tekstus rodo DApp ir tikrina testai; aiškumas svarbesnis                                      |
| kompiliatoriaus optimizatorius                                          | **atmesta** | norėta įvertinti tik kodo pakeitimus tomis pačiomis sąlygomis                                 |
| teisių spragų nerasta, bet testuose trūko kitų dalyvių bandymų          | **priimta** | pridėti 8 teisių testai                                                                       |
| patikrinti, kad gas pakeitimai nesugadino duomenų                       | **priimta** | pridėti 3 testai (naujo užsakymo pradinės reikšmės, termino įrašymas ir įvykis, termino riba) |

**Testai.** Tas pats `test/Shop.js` (46 testai) praeina su abiem sutarties versijomis: v0.2 – 46 passing, v0.3 – 46 passing. Seni 35 testai nepakeisti, todėl gas pakeitimai logikos nepakeitė; nauji teisių testai praeina ir su v0.2, t. y. teisės buvo teisingos jau anksčiau.

**Gas** (`npm run gas`, tie patys veiksmai naujame laikiname tinkle, Solidity 0.8.39, optimizatorius išjungtas):

| Funkcija               |      v0.2 |      v0.3 |   Skirtumas |
| ---------------------- | --------: | --------: | ----------: |
| deploy                 | 2 408 007 | 2 429 527 |     +21 520 |
| `buy`                  |    75 507 |    67 902 |      −7 605 |
| `confirmOrder`         |    74 236 |    55 276 |     −18 960 |
| `markDelivered`        |    56 464 |    34 796 |     −21 668 |
| `confirmReceived`      |    33 501 |    33 501 |           0 |
| `withdraw`             |    38 909 |    38 909 |           0 |
| `cancel`               |    58 419 |    58 419 |           0 |
| `refundAfterDeadline`  |    43 403 |    41 494 |      −1 909 |
| `completeAfterTimeout` |    33 295 |    31 387 |      −1 908 |
| pilna užsakymo eiga    |   278 617 |   230 384 | **−48 233** |

**Kodėl tokios kainos.** Daugiausia gas kainuoja rašymas į storage langelius (32 baitai): užpildyti tuščią langelį ~22 100 gas, pakeisti užpildytą ~5 000 gas. Kiekviena transakcija dar kainuoja bazinius 21 000 gas, o `deploy` brangiausias, nes į grandinę įrašomas visas sutarties kodas.

v0.2 užsakymas užėmė 4 langelius, nes terminai (`uint256`) buvo atskiruose langeliuose, todėl `confirmOrder` ir `markDelivered` užpildydavo naujus langelius. v0.3 terminai yra `uint64` ir sudėti šalia adresų (užsakymas užima 2 langelius), todėl tos funkcijos tik keičia jau užpildytus langelius. Iš čia didžiausias sutaupymas (−18 960 ir −21 668). `confirmReceived`, `withdraw` ir `cancel` nesikeitė, nes jų įrašai ir anksčiau keitė tik esamus langelius.

**Išvada.**

- Pagerėjo: pilna užsakymo eiga pigesnė 17,3 %; teisių testų padaugėjo nuo 6 iki 14.
- Pablogėjo: diegimas brangesnis 21 520 gas

## Šaltiniai ir DI

- Paskaitų skaidrės
- Paskaitos `voting-dapp` projektas
- DI (Claude) naudotas mokymuisi ir užduoties supratimui, padėjo rašyti kodą, ypač testus ir frontendą; v0.3 peržiūra aprašyta skyriuje „DI peržiūra (v0.3)“.
