# Blokų grandinių technologijos, 4 užduotis

## Problema

Pirkėjas nenori mokėti iš anksto, pardavėjas nenori siųsti prekės be apmokėjimo. `Shop` sutartis veikia kaip tarpininkas (escrow): laiko pirkėjo pinigus, kol pirkėjas patvirtina gavimą, ir pagal viešas, nekeičiamas taisykles juos išmoka pardavėjui arba grąžina pirkėjui.

## Dalyviai ir teisės

| Dalyvis | Kas tai | Ką gali daryti |
|---|---|---|
| Pardavėjas | paskyra, įdiegusi sutartį (vienas visai sutarčiai) | patvirtinti užsakymą ir paskirti kurjerį, užbaigti po termino, atsiimti pinigus |
| Pirkėjas | bet kuri paskyra (ne pardavėjas), sumokėjusi tikslią kainą; kiekvienas užsakymas turi savo pirkėją | pirkti, atšaukti iki patvirtinimo, patvirtinti gavimą, atgauti pinigus po pristatymo termino |
| Kurjeris | paskiria pardavėjas kiekvienam užsakymui atskirai | pažymėti pristatymą iki termino |

Teisės tikrinamos pagal konkretų užsakymą: vieno užsakymo pirkėjas ar kurjeris negali valdyti kito.

## Būsenos ir taisyklės

Kiekviena funkcija (išskyrus `buy`) gauna `orderId`. Būsena saugoma kiekvienam užsakymui atskirai.

| Funkcija | Kas kviečia | Būsena prieš → po |
|---|---|---|
| `constructor(itemName, price, deliveryPeriod, confirmPeriod)` | pardavėjas | užsakymų: 0 |
| `buy()` | ne pardavėjas | naujas užsakymas → `Paid` (grąžina `orderId`) |
| `cancel(orderId)` | pirkėjas | `Paid` → `Cancelled` |
| `confirmOrder(orderId, courier)` | pardavėjas | `Paid` → `Confirmed` (nustatomas `deliveryDeadline`) |
| `markDelivered(orderId)` | kurjeris, iki `deliveryDeadline` | `Confirmed` → `Delivered` (nustatomas `confirmDeadline`) |
| `refundAfterDeadline(orderId)` | pirkėjas, po `deliveryDeadline` | `Confirmed` → `Refunded` |
| `confirmReceived(orderId)` | pirkėjas | `Delivered` → `Completed` |
| `completeAfterTimeout(orderId)` | pardavėjas, po `confirmDeadline` | `Delivered` → `Completed` |
| `withdraw(orderId)` | pardavėjas | `Completed` (`paidOut = true`) |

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

`test/Shop.js`, rezultatas `35 passing`. Tikrinama:
- sėkminga eiga, dalyvių teisės, netinkami duomenys (suma, kurjerio adresas, neegzistuojantis `orderId`);
- veiksmų tvarka ir pakartojimai (dvigubas patvirtinimas, dvigubas išmokėjimas), atšaukimas;
- terminai;
- keli užsakymai (nuoseklūs ID, nepriklausomumas, teisės pagal užsakymą, atskiri terminai).

Po atmestų veiksmų tikrinama, kad būsena ir balansas nepasikeitė.

## Paleidimas

```bash
npm install
npm test          # testai
npm run node      # 1 terminalas: vietinis tinklas
npm run deploy    # 2 terminalas: sutarties diegimas
npm run web       # 2 terminalas: DApp adresu http://127.0.0.1:5173
```

Versijos: Node.js 22, Hardhat 3.23, Solidity 0.8.39, ethers 6.17.

MetaMask: pridėti tinklą RPC `http://127.0.0.1:8545`, chain ID `31337`, valiuta `ETH`, ir importuoti Hardhat paskyras iš `npm run node` išvesties: #0 pardavėjas, #1 pirkėjas, #2 kurjeris (vieši testiniai raktai, tik vietiniam tinklui). Perkrovus `npm run node`, reikia vėl paleisti `npm run deploy`, o MetaMask paskyroms paspausti *Delete activity and nonce data*.

Frontendas sutarties adresą ir ABI gauna iš `public/deployment.json`, kurį sukuria `npm run deploy`. Duomenys skaitomi per Hardhat RPC, transakcijos siunčiamos per MetaMask.

## DApp

| Mygtukas | Kas mato | Sutarties funkcija |
|---|---|---|
| Pirkti | ne pardavėjas | `buy()` |
| Atšaukti | pirkėjas, `Paid` | `cancel(orderId)` |
| Kurjerio adresas + Patvirtinti | pardavėjas, `Paid` | `confirmOrder(orderId, courier)` |
| Pažymėti pristatytą | kurjeris, `Confirmed`, iki termino | `markDelivered(orderId)` |
| Atgauti pinigus | pirkėjas, `Confirmed`, po termino | `refundAfterDeadline(orderId)` |
| Patvirtinti gavimą | pirkėjas, `Delivered` | `confirmReceived(orderId)` |
| Užbaigti po termino | pardavėjas, `Delivered`, po termino | `completeAfterTimeout(orderId)` |
| Atsiimti pinigus | pardavėjas, `Completed` | `withdraw(orderId)` |

Sąsaja rodo prisijungusią paskyrą, tinklą ir užsakymų būsenas; kiekvienam užsakymui rodomi tik tai paskyrai leistini veiksmai. Transakcijos eiga matoma būsenos juostoje (laukiama patvirtinimo → išsiųsta → įvykdyta bloke N), klaidos rodomos suprantamai. Paskyros ar tinklo pakeitimas MetaMask atnaujina puslapį, o mažame ekrane turinys rodomas vienu stulpeliu.

### Rankinis patikrinimas

Su MetaMask patikrinta: visa eiga (pirkimas → patvirtinimas → pristatymas → gavimas → atsiėmimas), atšaukimas, grąžinimas po termino, paskyros pakeitimas, transakcijos atmetimas piniginėje, neteisingas kurjerio adresas, sutarties atmetimas (`Invalid courier`) ir netinkamas tinklas. Visi atvejai veikė kaip tikėtasi.

| Neprisijungus | Transakcijos patvirtinimas |
|---|---|
| ![](images/vaizas-neprisijungus.png) | ![](images/pirkejas-laukia-patvirtinimo.png) |

| Atmesta piniginėje | Sutarties klaida |
|---|---|
| ![](images/pirkejas-rejected.png) | ![](images/pirkejas-vietoj-kurjerio.png) |

| Kurjerio vaizdas | Telefono vaizdas |
|---|---|
| ![](images/pristatymas.png) | ![](images/mobileVersion.png) |

## Šaltiniai ir DI
- Paskaitų skaidrės
- Paskaitos `voting-dapp` projektas
- DI (Claude) naudotas mokymuisi ir užduoties supratimui, padėjo rašyti kodą, ypač testus ir frontendą.