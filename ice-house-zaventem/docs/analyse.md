# Wat zegt de casedata?

**Met dezelfde trucks was ongeveer één op de zes annuleringen te vermijden als de twee handlers hun trucks deelden. Alleen de volgorde veranderen helpt bijna niet.**

Bron: 437.138 vluchten van 30/12/2021 tot 30/12/2023 uit de cursuscase, in de vorm waarin [Filip Vercauteren](https://github.com/filipvercauteren/de-ice) ze openbaar deelt. De data lijkt gegenereerd (elke dag exact 598 vertrekken) en zegt dus niets zekers over de echte luchthaven of de echte handlers. De berekening hieronder is van ons.

## Wat er gebeurde

- Op 230 dagen moest er ontijsd worden, samen 15.752 vluchten.
- 1.863 daarvan werden nooit ontijsd en vertrokken niet. Wij tellen ze als geannuleerd.
- 1.682 van die annuleringen (90%) vielen op 8 dagen met meer dan 400 ontijzingen.
- Ontijzen duurt langer dan wij dachten: mediaan 22 minuten voor de meeste toestellen, 28 tot 34 voor de grootste.

## Wat was te vermijden?

We speelden elke dag opnieuw af met dezelfde vluchten, spuittijden en trucks. Een korte vlucht die 180 minuten wacht, valt weg. De nabootsing van "zoals toen" geeft 1.860 annuleringen, tegen 1.863 in de data (correlatie per dag 0,9995).

| Werkwijze | Annuleringen | Verschil | Wacht op truck |
|---|---|---|---|
| Zoals toen | 1.860 | | 374.876 min |
| Volgorde van onze simulatie, contracten blijven | 1.824 | −2% | 405.910 min |
| 3 in plaats van 6 min tussen twee toestellen | 1.615 | −13% | 349.355 min |
| Trucks delen tussen handlers | 1.556 | −16% | 364.847 min |
| Delen én 3 min | 1.342 | −28% | 358.940 min |
| Ter vergelijking: elke handler één truck extra | 1.440 | −23% | 337.044 min |

De wachttijd telt alleen vluchten die nog vertrokken. Minder annuleringen betekent dus ook meer wachtende vluchten in dat cijfer.

**Op dagen tot 400 ontijzingen** verdwijnen met gedeelde trucks alle annuleringen (168 → 0) en daalt de wachttijd met 40% (110.936 → 67.089 min). **Op de 8 zwaarste dagen** daalt het aantal maar van 1.692 naar 1.556. Daar zijn te weinig trucks.

## De valkuil: niet elke wachttijd is slechte planning

Tussen gepland vertrek en ontijzen zit in totaal 661.915 minuten. Een groot deel daarvan viel terwijl er trucks vrij waren. Dat lijkt slechte planning, maar dat is het niet:

- vluchten zonder ontijzen gaan gemiddeld ook 24 minuten te laat van de gate;
- op dagen met hoogstens 50 ontijzingen is de wachttijd op ontijzen óók gemiddeld 24 minuten.

Die toestellen waren dus gewoon nog niet klaar. Geven we elk toestel zo'n gewone vertraging, dan komt de nabootsing op ongeveer 715.000 minuten. Dat is zelfs iets meer dan de echte 661.915. Er blijft geen onverklaarde wachttijd over die we aan slechte planning kunnen toeschrijven.

## Wat dit betekent voor ons voorstel

1. **Trucks delen is de sterkste hefboom die één coördinator heeft.** Onze regel "contracten blijven" sluit dat nu uit. Een tussenweg: de airline houdt haar contract, maar op ijsdagen mag ICE HOUSE een truck van de andere handler sturen, met verrekening. De groep moet dit beslissen en bij de handlers toetsen.
2. **Verkoop geen betere volgorde.** De winst zit in trucks die minder rijden en in delen.
3. **Beloof niets voor de zwaarste dagen.** Daar helpen alleen meer trucks of minder vluchten.

## Hoe zeker is dit?

- **De grens van 180 minuten** is een keuze. Bij 120 en 240 minuten blijft de winst van delen ongeveer 16%.
- **De 6 minuten tussen twee toestellen** is de waarde die Filip vond om de data na te spelen. Dat 3 minuten haalbaar is, weten we niet.
- **Het aantal trucks per dag** is afgeleid: het hoogste aantal dat tegelijk aan het spuiten was. Bij delen veronderstellen we dat elke truck elk toestel kan behandelen.
- **Gate of platform** staat niet in de data en zit dus niet in deze berekening.

## Zelf narekenen

```
git clone https://github.com/filipvercauteren/de-ice
pip install pandas pyarrow
python analyse/analyse.py
PYTHONPATH=analyse python analyse/controle.py
```

Resultaat per ijsdag: [`analyse_per_dag.csv`](analyse_per_dag.csv).
