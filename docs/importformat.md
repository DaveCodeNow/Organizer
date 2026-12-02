# HomeMind – Importformat für To-dos und Ziele

Dieses Dokument beschreibt, wie ein Text aussehen muss, damit HomeMind daraus To-dos, Ziele und Unterziele anlegt.
Gib es einer KI zusammen mit deinen Stichpunkten. Den Textblock, den sie liefert, fügst du in HomeMind ein:
**Ziele & To-dos → Drei-Punkte-Menü → „To-dos und Ziele importieren“**.

Vor dem Speichern zeigt HomeMind eine Vorschau mit Haken. Nicht Erkanntes ist dort rot markiert, offene Duplikate sind schon abgewählt.

## Grundregeln

1. Eine Zeile = ein Eintrag (To-do, Ziel, Unterziel, Kategorie oder Notiz).
2. Zuerst kommt der Titel, danach optionale Angaben, jeweils getrennt durch ` · ` (Mittelpunkt) oder ` | `.
3. Die Reihenfolge der Angaben ist egal, Groß-/Kleinschreibung auch.
4. Nur der Titel ist Pflicht. Ohne weitere Angaben entsteht ein To-do ohne Termin.
5. Die Ausgabe ist reiner Text in einem Codeblock, ohne Erklärungen dazwischen.
6. Aufzählungszeichen (`- `, `* `, `1. `) und Checkboxen (`[ ]`) am Zeilenanfang werden ignoriert, außer direkt unter einem Ziel. Dort machen sie Unterziele.

## Zeilentypen

Was eine Zeile ist, entscheidet ihr Anfang.

| Zeilenanfang | Bedeutung | Beispiel |
| --- | --- | --- |
| `# Name` | Kategorie für alle folgenden Zeilen, bis zur nächsten `#`-Zeile. Neue Kategorien werden angelegt. `# Ohne` hebt die Kategorie auf. | `# Haushalt` |
| `Ziel: Titel` | Legt ein Ziel an. Gibt es schon ein offenes Ziel mit gleichem Namen, bekommt es nur die neuen Unterziele. Einzige Angabe: Zieldatum mit `bis`. | `Ziel: Umzug geschafft · bis 30.04.2027` |
| `- Text` direkt unter `Ziel:` | Unterziel dieses Ziels. Gilt bis zur nächsten Leerzeile. Unterziele haben keine Angaben. | `- Kartons besorgen` |
| `> Text` | Notiz zur Zeile darüber (To-do oder Ziel). Mehrere `>`-Zeilen ergeben eine mehrzeilige Notiz. | `> Bei Oma nach Kartons fragen` |
| Leerzeile | Beendet die Unterziel-Liste eines Ziels. Die Kategorie bleibt. | |
| alles andere | To-do | `Fenster putzen · samstag` |

**Wichtig:** To-dos hängen in HomeMind nicht an einem Ziel, sondern nur an einer Kategorie.
Was beim Ziel abgehakt werden soll, muss ein Unterziel sein. Was einen Termin, eine Uhrzeit oder Punkte braucht, muss ein To-do sein.
Damit beides zusammengehört, stehen Ziel und To-dos unter derselben `#`-Kategorie.

## Angaben zu To-dos

Jede Angabe steht hinter dem Titel nach ` · `, je Art höchstens eine.

| Art | Erlaubte Schreibweisen | Wirkung |
| --- | --- | --- |
| Fester Tag | `heute`, `morgen`, `übermorgen`, Wochentag (`montag` … `sonntag`), `4.12.`, `am 4.12.`, `4.12.2027`, `2027-12-04` | Termin genau an diesem Tag, steht im Kalender. Ein Wochentag ist das nächste Vorkommen (heute eingeschlossen), ein Datum ohne Jahr ebenfalls. |
| Zeitraum / Frist | `diese Woche`, `nächste Woche`, `diesen Monat`, `dieses Jahr`, `bis 15.12.`, `bis freitag` | Erledigen bis zu diesem Tag, nicht im Kalender |
| Ohne Termin | `ohne Termin` oder keine Datumsangabe | Gruppe „Ohne Termin“ |
| Uhrzeit | `10:00`, `9 Uhr`, `9–11`, `14:30-16:00`, `9:30-11 Uhr` | Beginn bzw. Zeitfenster. Nur mit festem Tag, ohne Tag gilt heute. Bei einer Frist (`bis …`) wird die Uhrzeit verworfen. |
| Punkte-Stufe | `leicht`, `mittel`, `wichtig` | 1, 2 oder 3 Punkte |
| Wiederholung | `wöchentlich`, `monatlich`, `vierteljährlich`, `halbjährlich`, `jährlich` | Wiederkehrend ab dem Termin, ohne Tag ab heute |
| Kategorie nur für diese Zeile | `#Name` im Titel (ohne Leerzeichen im Namen) | Gilt statt der `#`-Überschrift für dieses To-do |

Alles andere bleibt im Titel stehen und wird in der Vorschau als „nicht erkannt“ markiert.
Deshalb keine eigenen Wörter wie „dringend“, „ca. 2 Std.“ oder „Sonntag Abend“ als Angabe verwenden.

## Vollständiges Beispiel

```
# Masterarbeit
Ziel: Masterarbeit abgeben · bis 31.03.2027
- Gliederung steht
- Kapitel 1 geschrieben
- Kapitel 2 geschrieben
> Abgabe online über das Prüfungsamt

Literatur sichten · morgen · 10:00–11:30 · wichtig
> Fokus auf Fanmobilität
Betreuer anschreiben · bis 15.12. · mittel
Schreibblock · montag · 9–12 · wöchentlich

# Haushalt
Kühlschrank abtauen · samstag · 10:00–11:00 · mittel · monatlich
Winterreifen wechseln · diesen Monat
Steuererklärung · bis 31.07.2027 · wichtig
Geschenk für Mama #Familie · nächste Woche

# Ohne
Ideen für Silvester sammeln
```

## Häufige Fehler

- **Datum ohne Punkt oder mit Monatsnamen** (`4 Dezember`, `Dez 4`): nicht erkannt. Immer `4.12.` schreiben.
- **Zeitangaben wie „abends“, „vormittags“:** nicht erkannt. Konkrete Uhrzeit oder weglassen.
- **Unterziele ohne `- ` oder mit Leerzeile davor:** werden zu To-dos.
- **Angaben bei Unterzielen:** Unterziele haben keine Termine. Was einen Termin braucht, als To-do unter dieselbe Kategorie schreiben.
- **Mehrere Angaben derselben Art** (zwei Daten): nur die letzte zählt.
- **Komma statt Mittelpunkt als Trenner:** Kommas gehören zum Titel. Nur ` · ` oder ` | ` trennen.

## Prompt-Vorlage für andere KIs

```
Du bekommst eine Formatbeschreibung (HomeMind-Importformat) und meine Stichpunkte.
Wandle die Stichpunkte in genau dieses Format um.
- Gib nur den fertigen Text in einem Codeblock aus, ohne Erklärungen.
- Verwende nur die erlaubten Schreibweisen aus der Beschreibung.
- Erfinde keine Termine, Uhrzeiten oder Stufen, die ich nicht genannt habe.
- Ordne alles einer passenden Kategorie (# Name) zu.
- Was zu einem Ziel gehört und keinen Termin hat, wird ein Unterziel; mit Termin wird es ein To-do unter derselben Kategorie.
- Wenn etwas unklar ist, frag vorher nach, statt zu raten.

Heute ist der <Datum>.

Formatbeschreibung:
<dieses Dokument einfügen>

Meine Stichpunkte:
<Stichpunkte einfügen>
```
