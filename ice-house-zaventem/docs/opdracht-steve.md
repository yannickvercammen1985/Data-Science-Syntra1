# Opdracht voor Steve: hoeveel vertraging was te vermijden?

Wij stellen één coördinator voor die al het ontijzen plant (ICE HOUSE). Voor de business case hebben we één cijfer nodig dat wij niet hebben: **hoeveel van de echte vertraging kwam door slechte planning op de dag zelf, en hoeveel kwam gewoon door te weinig trucks?**

Dat is jouw stuk. Je hoeft ons voorstel niet te kennen en niet op ons te wachten.

## Wat we van je nodig hebben

1. **Eén zin met een getal:** "Van de X minuten vertraging op ijsdagen was Y% te vermijden met dezelfde trucks."
2. **Eén tabel** `vermijdbaar_per_dag.csv`: datum, aantal ontijsd, geannuleerd, echte wachttijd, ideale wachttijd, vermijdbare minuten.
3. **Eén grafiek** die de business in tien seconden snapt.
4. **Eén halve pagina** met je aannames en wat je niet kon meten.

Klaar tegen de les in de week na de kerstvakantie. Dan leggen we alles samen.

## Het idee

Vermijdbare wachttijd = echte wachttijd − wachttijd bij een perfecte planning met evenveel trucks.

Wat overblijft bij een perfecte planning is een tekort aan trucks. Daar kan een coördinator niets aan doen.

## Stappenplan

**1. Begin met één dag: 14 december 2022.** Dat is de dag met de meeste annuleringen: 325 van de 594 vluchten die ontijsd moesten worden. Doe alle stappen eerst voor die dag en ga pas daarna verder.

**2. Controleer de data.** Je gebruikt de ontijsgeschiedenis uit de casemap (bij een andere groep heet ze `final_flights.csv`). Dit zijn de kolommen die je nodig hebt:

| Kolom | Waarvoor |
|---|---|
| `SCHEDULED_LOCAL_DTTM` | gepland vertrek |
| `DE_ICING_START` | begin van het ontijzen; leeg = niet ontijsd |
| `DEPARTURE_TIME` | echt vertrek |
| `DE_ICING_COMPANY` | Swissport of AviaPartner |
| `SUBTYPE` | grootte van het toestel, dus 1 of 2 trucks |
| `DRIVING_TIME`, `TAXI_TIME` | af te trekken om de spuittijd te vinden |
| `BLOCK_TIME` | opgelet, zie hieronder |

Let op drie dingen:
- `#MV` betekent ontbrekend, en decimalen staan met een komma.
- `DE_ICING_START` ligt vóór `BLOCK_TIME`. Vraag de instructeur wat `BLOCK_TIME` precies betekent voor je die kolom gebruikt.
- Een vlucht met een handler maar zonder `DE_ICING_START` (1.863 stuks) heeft ook geen vertrektijd. Wij lezen dat als geannuleerd. Het boek zegt nochtans dat annuleringen niet in de lijst staan. Vraag het na.

**3. Bereken per vlucht:**
- echte wachttijd = `DE_ICING_START` − `SCHEDULED_LOCAL_DTTM`
- spuittijd = `DEPARTURE_TIME` − `DE_ICING_START` − `DRIVING_TIME` − `TAXI_TIME`

**4. Tel de trucks.** Hoeveel toestellen worden er tegelijk ontijsd, per handler? Het hoogste aantal is een schatting van de trucks die die dag echt reden.

**5. Speel de dag opnieuw af met een perfecte planning.** Zelfde vluchten, zelfde spuittijden, zelfde aantal trucks per handler. Een truck die vrijkomt, neemt meteen het volgende toestel. Een eenvoudige wachtrij in Python volstaat.

**6. Trek af.** Echt − perfect = vermijdbaar. Doe dit voor de 10 zwaarste dagen en daarna voor alle ijsdagen.

**7. Reken om naar euro.** Gebruik 45 en 166 euro per minuut als onder- en bovengrens ([EUROCONTROL](https://ansperformance.eu/economics/cba/standard-inputs/latest/chapters/cost_of_delay.html)).

**8. Maak drie scenario's.** Wat als we 80%, 50% of 20% van de vermijdbare minuten echt wegwerken?

## Controleer jezelf

- Is de perfecte wachttijd ooit hoger dan de echte? Dan zit er een fout in de wachtrij of in het aantal trucks.
- Kom je voor 14 december in de buurt van wat er echt gebeurde als je de volgorde van die dag nabootst?
- **Grootste valkuil:** vluchten zónder ontijzen gaan ook gemiddeld 24 minuten te laat van de gate. Op rustige ijsdagen is de "wachttijd" op ontijzen precies even groot, ook als er trucks vrij zijn. Dat is dus gewone vertraging en geen slechte planning. Haal ze uit je cijfer.
- Wij maakten al [een eerste analyse](analyse.md). Bekijk ze pas als je zelf een getal hebt, en vergelijk dan. Een verschil is interessant: zoek uit waar het vandaan komt.
- De data lijkt gegenereerd: elke dag exact 598 vertrekken. Trek conclusies uit patronen, niet uit cijfers na de komma.

## Als je vastloopt

- Tijd tekort? Lever dan alleen 14 december af, maar wel volledig.
- Filip uit een andere groep deelt [zijn wachtrijmodel](https://github.com/filipvercauteren/de-ice) openbaar. Handig om je uitkomst mee te vergelijken. Schrijf je eigen versie, want je moet ze zonder AI kunnen uitleggen, en vermeld hem als bron.
- Je mag AI gebruiken. Noteer in het logboek wat AI voorstelde, wat je overnam en waarom.

## Startprompt voor Claude Code

```
Ik onderzoek vertraging door ontijzen op een luchthaven. In deze map staat de
ontijsgeschiedenis. Doel: per dag berekenen hoeveel wachttijd vermijdbaar was met
hetzelfde aantal trucks per handler, als verschil tussen de echte wachttijd en een
ideale wachtrij. Begin met 14 december 2022.
Bekijk eerst de data en toon me per kolom wat je denkt dat ze betekent, hoeveel
waarden ontbreken en wat niet klopt. Bouw daarna pipeline.py met één pure functie
per stap en tests. Stel me eerst een vraag op elke plek waar je zelf een aanname
zou maken. Begin pas met bouwen als alle vragen beantwoord zijn.
```
