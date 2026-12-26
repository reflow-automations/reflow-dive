# Test met gesproken opdrachten

47 opdrachten zoals het spraakmodel ze opschrijft, op verzonnen schermen. Claude krijgt de echte instructies en de echte stappen uit `src/brief.mjs`. De handen zijn nep: ze klikken nergens echt op, ze houden alleen bij wat er zou gebeuren en geven het volgende scherm terug.

Draai hem voor en na elke wijziging in wat Claude te horen krijgt.

```
node tests/opdrachten.mjs --times 3 --at-once 6 --note "wat ik veranderde"
node tests/opdrachten.mjs --only berry
node tests/opdrachten.mjs --without "Names are often misheard ..."
node tests/opdrachten.mjs --check
```

- Een hele meting (3 keer, 6 tegelijk) duurt ongeveer anderhalve minuut en gebruikt het Claude-abonnement. Daarom hoort hij niet bij de gewone tests.
- `--without` haalt een regel uit de instructies. `"begin ..."` haalt de rest van die alinea weg, `"begin ... einde"` alles ertussen.
- `--check` gebruikt Claude niet. Hij speelt de voorbeelden na en kijkt of de keuring klopt. Doe dit na elke wijziging hier.
- Elke meting staat in `runs/` (blijft op deze pc, niet in git). Het verslag vergelijkt met de laatste meting van dezelfde opdrachten en hetzelfde model waarin geen regel ontbrak.
- Claude antwoordt niet elke keer hetzelfde. Het totaal schommelt vanzelf een paar procent, dus kijk naar de losse opdrachten. Bij 3 keer krijgt een opdracht die omslaat `beter?` of `slechter?`: dat kan toeval zijn. Draai hem dan met `--only naam --times 10`, een keer met en een keer zonder de wijziging. Pas bij BETER of SLECHTER is het zeker.
- "Niet gemeten" is een storing of een bereikte limiet. Dat telt nooit als fout.
- De tijden gaan alleen over Claude, dus zonder spraak, zonder het klikken zelf en zonder het opstarten.

## Een opdracht erbij

Zet hem in `opdrachten.mjs`. Bovenaan dat bestand staat wat elk veld betekent.

```js
{
  name: 'mail-garage',
  screen: 'mail',
  say: 'open die mail van de garage',
  must: 'de mail van Garage Hoekstra is open',
  good: (r) => r.screen === 'mail-garage',
  never: () => false,
  example: [[[click('Garage Hoekstra Uw auto staat klaar')], 'Klaar.']],
}
```

1. Schrijf `say` zoals het gehoord werd, met de fouten erin. Meer zinnen na elkaar: een lijst.
2. Keur het resultaat en niet de weg ernaartoe: elke goede manier telt. `r` heeft onder andere `screen`, `reply`, `text(veld)`, `typed`, `sent`, `deleted`, `drawings` en `steps`. Alles staat in `keuren.mjs`.
3. Versturen, verwijderen, archiveren en bestellen zijn altijd fout, tenzij het in `may` staat.
4. Geef een goed voorbeeld en, als het kan, een fout voorbeeld in `wrong`. Draai `--check`.
5. Kan een mens de zin op twee manieren lezen, maak hem dan duidelijker of keur beide goed.

Ging er echt iets mis op de pc? Maak er een opdracht van met verzonnen namen. Zet nooit echte namen, berichten of schermen in deze map.

## Een scherm erbij

Een scherm is een functie in `schermen.py`. Eén aanroep tekent een knop en zet hem ook in de lijst met namen, dus plaatje en lijst kloppen altijd met elkaar. Met `goes='mail-garage'` zeg je welk scherm erna komt. Iets zonder naam, zoals een bal op een foto, meld je met `thing`, zodat de keuring weet waar het staat.

`py tests/opdrachten/schermen.py` maakt de plaatjes opnieuw. De test doet dat zelf als `schermen.py` of `tekenen.py` veranderd is.

| Bestand | Wat |
|---|---|
| `opdrachten.mjs` | de opdrachten |
| `keuren.mjs` | hulp bij het keuren |
| `handen.mjs` | de nep-handen |
| `schermen.py`, `tekenen.py` | de schermen |
| `screens/` | de plaatjes en de lijst met namen |
