# Jira Team Board Organizer

Chrome extension (Manifest V3) for Jira Cloud boards (e.g. **LC Nexus Board**). It lets you define a team per board and organizes the **Standup** participant list:

- team members appear **first**, in the order you choose;
- users who are not in the team are moved to the **end** of the list and labeled "not in team";
- non-team users can be removed from the list with one click (hidden locally, with a "Show again" option);
- the team is edited as **tags** (chips): type a name + Enter, click `×` to remove, drag to reorder.

> Note: "Remove" only hides the participant in your own browser. It does not delete the user or any issue in Jira.

## Installation

1. Download or clone the repository:
   ```
   git clone https://github.com/MihaAndronesi/jira-team-board.git
   ```
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `jira-team-board` folder.
5. (Optional) Pin the extension from the puzzle-piece menu.

## Usage

1. Open your board in Jira (e.g. `https://rws-dev.atlassian.net/jira/software/c/projects/LTLC/boards/692`) and start the **Standup** panel, which shows the participant list.
2. Click the extension icon:
   - check **Enable for this board**;
   - click **Import participants from Standup**, then remove (`×`) everyone who is not in your team and drag tags to set the order;
   - you can also type names manually and press Enter;
   - click **Save**.
3. The Standup list reorders immediately: team members first, the others last with a "not in team" badge and a **✕ Remove** button.
4. Use **Show again** (bottom right of the page) or the **Hidden users** tags in the popup to restore hidden participants.

### Working with several boards

Every board you configure becomes a **tab** at the top of the popup (the board open in the browser has a green dot). Click a tab to edit that team; each tab has its own enable switch, team members and hidden users. The team is tied to the board id in the URL (e.g. `.../boards/692` and `.../boards/7140`), and the extension also runs on `/jira/people/.../boards/...` pages. To add a new team, open that board in Jira, open the popup (a new tab appears for it) and set it up. Importing participants from Standup works for the board that is open in the browser tab.

The configuration is stored per board in `chrome.storage.sync`, so it follows your Chrome account across devices.

## How it works

- `content.js` runs on `*.atlassian.net/jira/software/*`, finds the Standup participants (`data-testid="rituals.standups.participant.item.<accountId>"`) and matches their names against your team list (case-insensitive, partial match).
- Reordering uses CSS `order`, without moving DOM nodes, so it does not conflict with Jira's React rendering. A `MutationObserver` re-applies the order whenever Jira re-renders the panel.
- The order affects how the list is displayed; the Previous/Next buttons in Standup may still follow Jira's internal order.
- `popup.html/js/css` is the configuration UI; **Diagnostics** shows the participants that were detected.

## Troubleshooting

Jira changes its HTML from time to time. If the list does not reorder, click **Diagnostics** in the popup to check whether participants are detected; otherwise adjust the selector in `findLanes()` in `content.js`.

## Structure

```
manifest.json      extension configuration
content.js         reorder/hide logic
content.css        styles for the badge, button and restore bar
popup.html/js/css  configuration UI (tag fields)
icons/             icons
```
