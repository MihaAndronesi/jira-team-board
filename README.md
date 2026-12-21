# Jira Team Board Organizer

Extensie Chrome (Manifest V3) pentru boardurile Jira Cloud (ex. **LC Nexus Board**). Îți permite să definești echipa pentru fiecare board:

- membrii echipei apar **primii**, în ordinea pe care o setezi;
- userii care nu fac parte din echipă sunt mutați **la finalul listei** și marcați cu „în afara echipei”;
- userii din afara echipei pot fi **eliminați** de pe board cu un click (ascunși local, cu opțiune de „Arată din nou”).

> Notă: „Elimină” ascunde lane-ul doar în browserul tău. Nu șterge userul și nici tichetele din Jira.

## Instalare

1. Descarcă sau clonează repo-ul:
   ```
   git clone https://github.com/MihaAndronesi/jira-team-board.git
   ```
2. În Chrome deschide `chrome://extensions`.
3. Activează **Developer mode** (dreapta sus).
4. Apasă **Load unpacked** și alege folderul `jira-team-board`.
5. (Opțional) Fixează extensia în bara Chrome cu iconița puzzle.

## Utilizare

1. Deschide boardul în Jira (ex. `https://rws-dev.atlassian.net/jira/software/c/projects/LTLC/boards/692`).
2. Din **Group** alege **Assignee**, ca să apară câte un lane per user.
3. Apasă iconița extensiei:
   - bifează **Activează pentru acest board**;
   - apasă **Importă userii de pe board**, apoi lasă în listă doar membrii echipei, în ordinea dorită (câte un nume pe linie);
   - apasă **Salvează**.
4. Boardul se reordonează imediat. Pe lane-urile din afara echipei apare butonul **✕ Elimină**.
5. Din colțul din dreapta jos poți apăsa **Arată din nou** pentru a reafișa userii ascunși.

Configurația se salvează per board (`chrome.storage.sync`) și se sincronizează între dispozitivele cu același cont Chrome.

## Cum funcționează

- `content.js` rulează pe paginile `*.atlassian.net/jira/software/*`, detectează antetele de swimlane (`data-testid` care conține `swimlane` și `header`) și potrivește numele cu lista echipei (potrivire parțială, fără diferențe majuscule/minuscule).
- Reordonarea se face prin CSS (`order`), fără a muta noduri DOM, ca să nu intre în conflict cu React din Jira. Un `MutationObserver` reaplică ordinea când Jira redesenează boardul.
- `popup.html/js` gestionează configurația; butonul **Diagnostic** afișează lane-urile și `data-testid`-urile găsite.

## Depanare

Jira își schimbă periodic structura HTML. Dacă lane-urile nu se reordonează, apasă **Diagnostic** în popup: vei vedea lista de `data-testid` cu „swimlane” din pagină. Ajustează `DEFAULT_SELECTORS.header` din `content.js` (sau `selectors` în configurație) cu valoarea corectă.

## Structură

```
manifest.json   configurația extensiei
content.js      logica de reordonare/ascundere
content.css     stiluri pentru badge, buton și bară
popup.html/js/css  interfața de configurare
icons/          iconițe
```
