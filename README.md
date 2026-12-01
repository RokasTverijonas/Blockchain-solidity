# Blokų grandinių technologijos, 4 užduotis

## Problema

Pirkėjas nenori mokėti iš anksto, pardavėjas nenori siųsti prekės be apmokėjimo. `Shop` sutartis veikia kaip tarpininkas (escrow): laiko pirkėjo pinigus, kol pirkėjas patvirtina gavimą, ir pagal viešas, nekeičiamas taisykles juos išmoka pardavėjui arba grąžina pirkėjui.

## Dalyviai ir teisės
 
| Dalyvis | Kas tai | Ką gali daryti |
|---|---|---|
| Pardavėjas | paskyra, įdiegusi sutartį | patvirtinti užsakymą ir paskirti kurjerį, atsiimti pinigus |
| Pirkėjas | pirmas sumokėjęs tikslią kainą | pirkti, atšaukti iki patvirtinimo, patvirtinti gavimą |
| Kurjeris | paskiria pardavėjas | pažymėti pristatymą |

## Būsenos ir taisyklės
 
| Funkcija | Kas kviečia | Būsena prieš → po |
|---|---|---|
| `constructor(itemName, price)` | pardavėjas | → `Created` |
| `buy()` | ne pardavėjas | `Created` → `Paid` |
| `cancel()` | pirkėjas | `Paid` → `Cancelled` |
| `confirmOrder(courier)` | pardavėjas | `Paid` → `Confirmed` |
| `markDelivered()` | kurjeris | `Confirmed` → `Delivered` |
| `confirmReceived()` | pirkėjas | `Delivered` → `Completed` |
| `withdraw()` | pardavėjas | `Completed` (`paidOut = true`) |

Galutinės būsenos: `Completed`, `Cancelled`. Neleistinas veiksmas atmetamas su `require` žinute (`Only seller`, `Wrong state`, `Wrong amount` ir kt.), būsena ir lėšos nepasikeičia.

## Sekų diagrama

![Sekų diagrama](images/sDiagram.png)

1. Pardavėjas įdiegia sutartį su preke ir kaina (`Created`).
2. Pirkėjas sumoka 1 ETH, pinigai lieka sutartyje (`Paid`).
3. Kol užsakymas nepatvirtintas, pirkėjas gali `cancel()` ir atgauti pinigus (`Cancelled`).
4. Pardavėjas patvirtina ir paskiria kurjerį (`Confirmed`), kurjeris pažymi pristatymą (`Delivered`).
5. Pirkėjas patvirtina gavimą (`Completed`), pardavėjas atsiima 1 ETH (`withdraw`).

## Ką užtikrina sutartis ir ribos
 
Užtikrina: veiksmus atlieka tik teisę turintis dalyvis, tik nustatyta tvarka; mokėjimas išmokamas vieną kartą ir tik vienai šaliai; ETH siunčiamas po būsenos pakeitimo.

Ribos:
- sutartis negali patikrinti fizinio pristatymo, ji pasitiki kurjerio ir pirkėjo patvirtinimais;
- jei kurjeris ar pirkėjas neatlieka veiksmo, procesas sustoja ir pinigai lieka sutartyje (terminų nėra);
- viena sutartis yra viena prekė ir vienas užsakymas.

## Testai
 
`test/Shop.js`, rezultatas `18 passing`. Tikrinama: sėkminga eiga, dalyvių teisės, netinkami duomenys (suma, kurjerio adresas), veiksmų tvarka ir pakartojimai (dvigubas pirkimas, dvigubas išmokėjimas), atšaukimas ir lėšų apskaita. Po atmestų veiksmų tikrinama, kad būsena ir balansas nepasikeitė.

## Paleidimas
 
```bash
npm install
npm test          # testai
npm run node      # 1 terminalas: vietinis tinklas
npm run deploy    # 2 terminalas: sutarties diegimas
```
 
 ## Šaltiniai ir DI
 - Paskaitų skaidrės
 - Paskaitos `voting-dapp` projektas
 - DI (Claude) naudotas mokymuisi ir užduoties supratimui, padėjo rašyti kodą, ypač testus.
