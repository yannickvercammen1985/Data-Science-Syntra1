# ICE HOUSE: één coördinator voor al het ontijzen

**[Bekijk de presentatie](https://yannickvercammen1985.github.io/Data-Science-Syntra1/ice-house-zaventem/)** (minder dan 5 minuten lezen) · **[Open de 3D-simulatie](https://yannickvercammen1985.github.io/Data-Science-Syntra1/ice-house-zaventem/simulatie.html)**

[![De simulatie van ICE HOUSE](assets/preview.jpg)](https://yannickvercammen1985.github.io/Data-Science-Syntra1/ice-house-zaventem/simulatie.html)

Groepswerk voor de opleiding Data Scientist van Syntra, module Discover. Op een ijsdag beslissen piloten laat, werken twee handlers elk met een eigen lijst en ziet niemand het geheel. Ons voorstel: alle aanvragen gaan naar één coördinator, die om de 30 minuten een nieuw plan krijgt.

## Wat je in de simulatie kunt doen

- wisselen tussen **Vandaag** en **ICE HOUSE**, op exact dezelfde vluchten
- het ijs, de startbaan en de capaciteit van skeyes aanpassen
- types en aantallen vliegtuigen en trucks kiezen, of één truck aanklikken en buiten dienst zetten
- instellen hoe goed de voorspelling is en hoeveel piloten op tijd beslissen
- 40 andere ochtenden laten doorrekenen
- de rondleiding van zes stappen volgen

Werkt in de browser, ook op een telefoon. Er wordt niets geïnstalleerd of opgeslagen.

## Wat zit waar

| Bestand | Inhoud |
|---|---|
| `src/engine.js` | het rekenmodel, zonder beeld |
| `src/geo.js` | plattegrond: echte banen, schematische gebouwen, dienstwegen, kortste route |
| `src/world.js`, `src/app.js` | 3D-beeld en bediening |
| `src/slides.mjs` | tekst van de presentatie, voor web én PowerPoint |
| `src/motion.js` | beweging en verkeersregeling: niemand vertrekt voor zijn hele route vrij is |
| `tests/` | 30 tests, waarvan 15 op verkeer en botsingen (`npm test`, duurt enkele minuten) |
| `scripts/botsingen.mjs` | zoekt botsingen in honderden willekeurige ochtenden |
| [`docs/model.md`](docs/model.md) | alle aannames en bronnen |
| [`docs/analyse.md`](docs/analyse.md), `analyse/` | analyse van 437.138 vluchten uit de casedata |
| [`docs/logboek.md`](docs/logboek.md) | beslissingen, en wat AI voorstelde |
| [`docs/ICE-HOUSE-presentatie.pptx`](docs/ICE-HOUSE-presentatie.pptx) | bewerkbare presentatie met sprekersnotities |

## Eerlijk over de cijfers

Dit is een vereenvoudigd model met eigen aannames, geen meting. Het zegt niets over de echte prestaties van Brussels Airport, skeyes, Swissport of AviaPartner, en is niet door of voor hen gemaakt. Bij een tekort aan startcapaciteit levert ICE HOUSE in het model geen tijdwinst op.

Gebouwd met hulp van Claude (AI). 3D met [three.js](https://threejs.org) (MIT), lettertype IBM Plex (OFL).
