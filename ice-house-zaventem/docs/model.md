# Zo rekent de simulatie

De simulatie speelt één ochtend af, van 06:00 tot de laatste vlucht weg is. Dezelfde vluchten, met hetzelfde weer en dezelfde trucks, gaan twee keer door het model: één keer zoals vandaag en één keer met ICE HOUSE. Het verschil komt dus alleen van de werkwijze.

**Dit is een denkmodel, geen meting.** De meeste getallen hieronder zijn aannames van ons. Swissport en AviaPartner zijn de handlers uit de cursuscase. Hun resultaten in de simulatie zeggen niets over de echte bedrijven.

## De twee werkwijzen

| | Vandaag | ICE HOUSE |
|---|---|---|
| Aanvraag | rond het moment dat het toestel klaar is | 45 min vooraf, bij één coördinator |
| Volgorde | per handler: lange vluchten eerst, dan wie het luidst roept | kort werk eerst, maar wie langer dan 45 min wacht gaat voor |
| Welke truck? | de truck die het langst vrij is | de dichtste vrije truck van de juiste handler |
| Voorsprong | geen | truck vertrekt voor het toestel klaar is |
| Startbaan | niet bekeken | pas spuiten als het toestel op tijd kan starten |
| Herplannen | per oproep | elke 30 min, nieuwe aanvragen sluiten achteraan aan |

## Wat uit een bron komt

| Gegeven | Bron |
|---|---|
| Ligging en lengte van de drie banen | [eAIP van skeyes, EBBR AD 2](https://ops.skeyes.be/html/belgocontrol_static/eaip/eAIP_Main/html/eAIP/EB-AD-2.EBBR-en-GB.html), geraadpleegd op 30/12/2026 |
| Drie remote platformen: Whiskey, Mike en South | [Brussels Airport, december 2019](https://www.brusselsairport.be/brusselsairportnews/nl/december-2019/luchthavenwinteroperaties-wat-is-dat) |
| Baan sneeuwvrij maken: een half uur zonder starts | [Brussels Airport, SOS winter weather](https://www.brusselsairport.be/en/airport-operations/operations/airport-operations-plan/apoc/sos-winter-weather) |
| 45 tot 166 euro per minuut vertraging aan de gate, prijzen 2022 | [EUROCONTROL Standard Inputs, hoofdstuk 16](https://ansperformance.eu/economics/cba/standard-inputs/latest/chapters/cost_of_delay.html) |
| Eén toestel tegelijk per remote plaats, belangen van de partijen | Cursusboek Practical Business Python, §1.8 |
| Swissport 5 + 5 trucks, AviaPartner 4, open bakjes niet op het platform, één platform tegelijk open | Cursuscase, via de voorbereiding van een medecursist. Zelf nog na te kijken in `de-icing.pptx` |
| Spuittijd narrow-body 19, 22, 27 min bij IceCon 1, 2, 3 (regionaal 16, 18, 22; wide-body 26, 30, 36), elk ±15% | Kwartielen uit de [casedata](analyse.md). Dat het laagste kwart bij licht ijs hoort en het hoogste bij zwaar ijs, is onze aanname |
| Vlootmix 20/70/10 en 40% klanten van AviaPartner | Afgerond uit de casedata |
| 1 truck voor een narrow-body, 2 voor een wide-body; korte vlucht vervalt na 180 min, lange vluchten vervallen niet | [filipvercauteren/de-ice](https://github.com/filipvercauteren/de-ice), dat hiermee de casedata naspeelt |

## Wat wij aannemen

| Aanname | Waarde |
|---|---|
| Kans dat een toestel ontijsd moet worden bij IceCon 1, 2, 3 | 40%, 75%, 100% |
| Beschermtijd (holdover) bij IceCon 1, 2, 3 | 45, 30, 20 min |
| Truck klaarmaken na een toestel | 3 min plus rijden aan 25 km/u; 1,5 min op het platform |
| Bellen en doorgeven, enkel vandaag | 2 min |
| Startcapaciteit skeyes | 40 per uur; bij laag zicht 60% daarvan |
| Pushback en taxi | 4 min plus taxi aan 30 km/u |
| Pieren, taxiwegen, plaats van platformen en ICE HOUSE | schematisch getekend; toestellen 1,5 keer te groot |
| Welk platform bij welke startbaan hoort | onze keuze |

De 2 minuten beltijd wegen door. Zet je ze op nul, dan daalt de winst bij matig ijs van 2.056 naar 1.071 minuten per ochtend.

In de [analyse van de casedata](analyse.md) levert een andere volgorde alleen bijna niets op. De winst in deze simulatie komt vooral van trucks die vroeger vertrekken en minder ver rijden. Zie ze dus als een bovengrens.

## Wat niet in het model zit

- aankomsten, en trucks die moeten bijtanken
- personeel plannen op basis van de voorspelling
- passagiers die een overstap missen
- de kost van de tool en van de bemanning

## Zelf narekenen

```
npm install
npm test
node scripts/results.mjs
```

`results.mjs` rekent alle cijfers uit de presentatie opnieuw uit, over 200 ochtenden per scenario, en schrijft ze naar `docs/resultaten.json`.
