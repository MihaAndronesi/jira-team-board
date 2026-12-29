# Jira Team Board Organizer

Chrome extension (Manifest V3) for Jira Cloud boards (e.g. **LC Nexus Board**). It lets you define a team per board and organizes the **Standup** participant list:

- team members appear **first**, in alphabetical order;
- users who are not in the team are moved to the **end** of the list and labeled "not in team";
- non-team users can be removed from the list with one click (hidden locally, with a "Show again" option);
- the team is edited as **tags** (chips): type a name + Enter, click `×` to remove, both lists are sorted alphabetically, and a small **A → Z / Z → A** button above each list switches the sort direction.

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

## Updating

Click the **ⓘ** button in the popup header to open this repository and see the latest changes. When a newer version exists on GitHub, the button shows a red **Update** badge and the header shows `vX → vY`. To update:

1. `git pull` in your local copy (or download the repository again and replace the folder).
2. Open `chrome://extensions` and click **Reload** on the extension.

> The update check reads `manifest.json` from the `main` branch on GitHub; if the repository is private or you are offline, the button simply opens the repository without a badge.

## Usage

1. Open your board in Jira (e.g. `https://rws-dev.atlassian.net/jira/software/c/projects/LTLC/boards/692`) and start the **Standup** panel, which shows the participant list.
2. Click the extension icon:
   - check **Enable for this board**;
   - click **⬇ Import** (adds only users that are not already in a list; "Unassigned" is ignored), then remove (`×`) everyone who is not in your team (each list has an **A → Z / Z → A** sort button; the Standup order follows the Team members sort);
   - you can also type names manually and press Enter;
   - click **Save**.
3. The Standup list reorders immediately: team members first, the others last with a "not in team" badge and a **✕ Remove** button.
4. **Save** stores the changes (the popup stays open); a small "Unsaved changes" note shows when you have edits that are not saved, and **Cancel** asks before discarding them. Lists with more than 10 users get a **Filter…** box.
5. Use **Show again** (bottom right of the page) or the **Hidden users** tags in the popup to restore hidden participants.

### Working with several boards

Every board you configure becomes a **tab** at the top of the popup (the board open in the browser has a green dot). The tab of the team that contains **your** Jira name (the logged-in user) is always first and marked with a ★. Every tab has an **↗ Open this board** link, so you can use the extension instead of bookmarks (the link is saved the first time you open the popup on that board, and refreshed on later visits). Click a tab to edit that team; each tab has its own enable switch, team members and hidden users. The team is tied to the board id in the URL (e.g. `.../boards/692` and `.../boards/7140`), and the extension also runs on `/jira/people/.../boards/...` pages. To add a new team, open that board in Jira, open the popup (a new tab appears for it) and set it up. Importing participants from Standup works for the board that is open in the browser tab.

The configuration is stored per board in `chrome.storage.sync`, so it follows your Chrome account across devices.

## How it works

- `content.js` runs on `*.atlassian.net/jira/software/*`, finds the Standup participants (`data-testid="rituals.standups.participant.item.<accountId>"`) and matches their names against your team list (case-insensitive, partial match).
- Reordering uses CSS `order`, without moving DOM nodes, so it does not conflict with Jira's React rendering. A `MutationObserver` re-applies the order whenever Jira re-renders the panel.
- The order affects how the list is displayed; the Previous/Next buttons in Standup may still follow Jira's internal order.
- `popup.html/js/css` is the configuration UI (**Save** stores the changes, **Cancel** closes the popup without saving).

## Troubleshooting

Jira changes its HTML from time to time. If the list does not reorder or **⬇ Import** finds nobody, make sure the Standup panel is open, then adjust the selector in `findLanes()` in `content.js`.

## Structure

```
manifest.json      extension configuration
content.js         reorder/hide logic
content.css        styles for the badge, button and restore bar
popup.html/js/css  configuration UI (tabs, tag fields, update info)
icons/             icons
```
