# Queued

Queued gives you rows of films and series for Stremio, AIOStreams, Nuvio and Jellyfin apps such as Odin. It has two parts:

- **An addon** that works as soon as the site is online, with a set of ready-made rows.
- **A studio**, a web page where you make your own home screen and install it in your apps.

It runs for free on GitHub Pages. There is no server, no database and no login. Queued only provides lists of titles. It does not provide streams.

## Make your home screen

Open the studio. The page is your home screen, already finished. Three things are enough:

1. **Type what you want to see** in the box at the bottom, for example `trending movies, anime, 90s horror, Netflix`. Each part between commas becomes a row that fills itself.
2. **Tap anything to change it.** You get its name, its covers or shape, what it shows and its place. The rest waits under **More**.
3. **Press Install** and choose the app you watch in.

Everything is saved in your browser as you go, and **Undo** takes back any step.

| To do this | Do that |
| --- | --- |
| Get movies, series or both | A row shows both unless you type "movies" or "series". Tap the row to change it. |
| Rename a row | Type a new name. The titles stay as they are, and a button offers to fill the row with what the new name says. |
| Change the order | Drag a row by its heading, or drag a cover. On a phone, hold for a moment first. With a keyboard, use the arrow keys on the handle. |
| Restyle covers | Tap a heading to dress all its covers at once, or one cover to change only that. **Design this cover** has words, colours and your own picture. |
| Pick your own titles | Tap a row, then **More**, and open the list of titles. A row you change by hand becomes your own list and stops updating daily. |
| Combine two rows | Tap a row, then **More**, then **Where titles come from**. You can split them again whenever you want. |
| Look through everything | Press **Browse everything** under the box. You can also bring a list, search for one title or describe a mood there. |

The menu with the three dots has the rest: ready-made screens, how it looks on a TV or a phone, profiles, a link to share, backups, filters and a health check.

The big picture on top is made by your app. Queued only shows where it sits.

### Rows that fill themselves

The site keeps a pool of several thousand titles, refreshed once a day from TMDB. A row such as "Korean thrillers" is a set of tags, and the titles are looked up each time. With the Worker, a row holds up to 500 titles and your app loads more as you scroll. A build saved to GitHub is a snapshot: publish it again to refresh it.

## No keys, no accounts

Everything above works without an API key and without signing up. That includes rows that fill themselves, moods, adding titles by name, covers, sharing and backups. Lists can come from MDBList, or from a CSV file exported from Letterboxd or IMDb.

Cover tiles appear in Nuvio, in AIOStreams' own app and, through AIOStreams, in Jellyfin apps. Stremio has no tiles, so there the same rows appear one below the other.

The setup called Everything is what this site already serves, so it installs at once. **Your own** build needs a place where apps can read it. If the owner of the site has set up the [optional Worker](#4-optional-personal-links-with-a-cloudflare-worker), your link is ready and you need no account. Otherwise you publish to your own free GitHub repository, or set up the Worker yourself.

### Optional extras

These keys add something but are never required. Each one is typed into the studio and kept in your browser.

| Key | What it adds | How to get it |
| --- | --- | --- |
| Gemini, Groq or OpenRouter | A row from any description, chosen by an AI model instead of matched against the library | Sign in and create a key at [Google AI Studio](https://aistudio.google.com/apikey), [Groq](https://console.groq.com/keys) or [OpenRouter](https://openrouter.ai/settings/keys). Each has a free allowance, and one key is enough. |
| TMDB | Better matches for new and less known titles | Make a free account at [themoviedb.org](https://www.themoviedb.org), open your account settings, choose **API** and request a key. Use the shorter "API key", not the long "read access token". |
| PublicMetaDB | Lists you keep on PublicMetaDB | Sign in there, open **Settings**, then **API**, and press **Create**. |
| RPDB | Posters with ratings printed on them | Follow the steps at [ratingposterdb.com](https://ratingposterdb.com). Keys normally come with a paid subscription. |

## 1. Put it online with GitHub Pages

In these steps, `<user>` is your GitHub name and `<repo>` is the name of the repository.

1. Open the repository on github.com. It must be **public** on a free GitHub account. To check, open **Settings** and scroll down to **Danger Zone**.
2. Go to **Settings**, then **Pages** in the left column.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Under **Branch**, choose **main** and **/ (root)**, then press **Save**.
5. Wait a minute or two and reload the page. GitHub shows the address of your site.

| Address | What it is |
| --- | --- |
| `https://<user>.github.io/<repo>/` | The studio |
| `https://<user>.github.io/<repo>/manifest.json` | The addon |
| `https://<user>.github.io/<repo>/editor.html` | The curator, for you as the owner |

## 2. Use the ready-made addon

There is nothing to set up. Copy `https://<user>.github.io/<repo>/manifest.json` and add it to an app as described in [step 5](#5-install-it-in-your-apps).

The rows in this addon are the ones marked as default in `catalogs_index.json`. You can change that in the curator.

## 3. Turn on the daily update

A GitHub Action refreshes the rows every day, repairs missing details and writes what changed to `changelog.json`.

1. Go to **Settings**, then **Actions**, then **General**.
2. Under **Workflow permissions**, choose **Read and write permissions** and press **Save**.
3. Open the **Actions** tab. If GitHub asks whether to enable workflows, agree.
4. Choose the update workflow in the left column and press **Run workflow**. A green tick means it worked. From now on it runs by itself.

### Add ratings with a free TMDB key (recommended)

The update runs without any key, but the ready-made rows then have **no ratings**, and filtering by rating has nothing to work with. The repository is public and IMDb does not allow its ratings to be republished, so Queued uses TMDB scores instead. For that you need a free key:

1. Make an account at [themoviedb.org](https://www.themoviedb.org) and confirm your email address.
2. Click your profile picture, choose **Settings**, then **API** in the left column, and request a key. Describe your use honestly.
3. Copy the shorter value, **API Key**.
4. In your GitHub repository, go to **Settings**, then **Secrets and variables**, then **Actions**, and press **New repository secret**.
5. Enter `TMDB_API_KEY` as the name, paste the key as the value, and press **Add secret**.
6. Open the **Actions** tab and run the update workflow once more. Ratings appear a few minutes after it finishes.

The key stays in GitHub's secrets and is not written into any file. TMDB is free for non-commercial use as long as you credit it, which the studio and this page do. TMDB calls a project commercial when its primary purpose is to make revenue. If that could apply to you, read the [TMDB terms](https://www.themoviedb.org/api-terms-of-use) or ask TMDB first. This page is not legal advice.

If you want rows that follow a list on MDBList, add a second secret in the same way. Name it `MDBLIST_API_KEY` and use the key from the **API Access** section of your [MDBList preferences](https://mdblist.com/preferences/).

GitHub switches off scheduled actions in a public repository after 60 days without activity. If that happens, open the **Actions** tab, choose the workflow and press **Enable workflow**. [GitHub explains it here](https://docs.github.com/en/actions/managing-workflow-runs/disabling-and-enabling-a-workflow).

## 4. Optional: personal links with a Cloudflare Worker

GitHub Pages can only serve finished files. The Worker is one small script that reads a build out of the link itself and answers with exactly those rows. With it, every visitor gets a personal address with no account. It stores nothing. It can also read a build from a GitHub Gist, which gives an address that never changes.

A free Cloudflare account is enough. The first way is the easiest, and later changes to the Worker then go live by themselves.

### Connect this repository

1. In your own copy, set `CATALOG_BASE` to `https://<user>.github.io/<repo>` in both `wrangler.toml` and `worker/wrangler.toml`.
2. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com), open **Workers & Pages** and press **Create application**.
3. Choose **GitHub**, sign in if asked, and pick this repository.
4. Name the Worker `queued`, the same name as in `wrangler.toml`. Leave the other settings as they are: no build command, and `npx wrangler deploy` as the deploy command.
5. Press **Save and Deploy**. Then open the address of the Worker, which looks like `https://queued.<name>.workers.dev`. It should answer with a short status text.

Optional: the daily update commits new titles, and each commit starts a short build. To build only when the Worker itself changed, open **Settings**, **Build**, **Build watch paths** and include only `worker/*` and `wrangler.toml`.

### Paste the script instead

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) and open **Workers & Pages**.
2. Press **Create application**, then **Create Worker** (the "Hello World" example). Name it `queued` and press **Deploy**.
3. Press **Edit code**. Delete everything in the editor, paste the whole content of [`worker/worker.js`](worker/worker.js), and press **Deploy**.
4. Go back to the Worker and open **Settings**. Under **Variables and Secrets**, press **Add**. Choose the type **Text**, enter `CATALOG_BASE` as the name and `https://<user>.github.io/<repo>` as the value, without a slash at the end. If your site has its own domain, enter that domain instead, because the Worker does not follow redirects. Press **Deploy**.
5. Open the address of the Worker, which looks like `https://queued.<name>.workers.dev`. It should answer with a short status text.

Cloudflare changes its dashboard now and then, so a button may have a slightly different name.

### With Wrangler

You need [Node.js](https://nodejs.org).

1. Open `worker/wrangler.toml` and set `CATALOG_BASE` to `https://<user>.github.io/<repo>`.
2. In Terminal, run:

```sh
cd worker
npx wrangler deploy
```

3. Sign in when the browser opens. Wrangler prints the address of the Worker.

### Tell the studio about it

- **Only for you:** go to **Install** in the studio and choose your app. Press **Use a Cloudflare Worker**, or **Change how it is hosted** and then **A link**. Paste the address in **Worker address**.
- **For every visitor:** open `catalogs_index.json` and add the address to the `addon` part, then commit the change:

```json
"addon": { "id": "io.github.queued", "name": "Queued", "worker": "https://queued.<name>.workers.dev" }
```

Keep the other values that are already in that part.

## 5. Install it in your apps

Every build has two addresses. **Install** in the studio shows the right one for each app.

| Address | Ends in | For |
| --- | --- | --- |
| Ordinary address | `/manifest.json` | Stremio, Nuvio, and AIOStreams when you watch in Stremio |
| Tiles address | `/tiles/manifest.json` | AIOStreams when you watch in its own app or in a Jellyfin app |

Never put the tiles address straight into Stremio or Nuvio. They would show each tile as a broken movie.

### Stremio

Press **Install in Stremio** in the studio, or scan the QR code with your phone. You can also paste the ordinary address into the search field on the Addons page of Stremio. Tiles appear as ordinary rows.

### AIOStreams

1. Open the configure page of your AIOStreams and go to **Addons**.
2. Choose **Add by URL**. On older versions, install **Custom** from the Marketplace.
3. Paste the address in **Manifest URL**: the ordinary address if you watch in Stremio, the tiles address if you watch in the AIOStreams app or a Jellyfin app.
4. For the tiles address, keep **AIOMetadata** installed in AIOStreams. Queued only sends lists, and AIOMetadata opens each title with its seasons and episodes. In its settings, turn off its own catalogs that you do not want, so rows are not doubled. If you do not have it, Cinemeta works too. Without either, titles open empty.
5. Save. Reinstall AIOStreams in Stremio if the new rows do not appear.

A shared AIOStreams host can have its own rules about which addresses it accepts.

### Odin

Odin signs in to a Jellyfin server, and AIOStreams can be that server. You need an AIOStreams configuration, on a public instance or your own.

1. Add the **tiles address** to AIOStreams as described above, with AIOMetadata kept installed, and save.
2. In AIOStreams, open **AIOStreams app**, then **Setup**. Under **Connect**, copy the **Address with a sign-in picker**. Treat it like a password.
3. In Odin, add a Jellyfin server with that address, pick your profile and enter your AIOStreams password.

This follows the AIOStreams documentation for Jellyfin apps. It has not been tried in Odin itself yet.

### Nuvio

1. Open **Settings**, then **Addons**, paste the ordinary address in **Addon URL** and choose **Install Addon**.
2. For tiles, choose Nuvio under **Install** in the studio, press **Download tiles file** and import that file under **Collections** in Nuvio.

### AIOMetadata

Under **Install**, the **AIOMetadata** part does two things:

1. **Bring my AIOMetadata groups.** Pick the file you exported from AIOMetadata's collection builder. Its groups become a screen you can restyle: covers, names, order, and what to hide. The file is read in your browser and is not saved there, because it can hold private addresses. After a reload you pick the same file again to finish.
2. **Download the file** and import it in the collection builder. Keep your original export as a backup, and choose **Overwrite**, because Merge does not change covers that exist already.

Lists and their settings go back as they were. A cover needs a public https address, so where only Queued can show one, the file keeps the original and the page names it. A screen made in Queued can be downloaded too. Its rows are then read from this site or from your Worker. Use either this file or Queued's own address, not both, or every row shows up twice.

### More apps

- **Infuse, Swiftfin, Findroid, Streamyfin and Kodi** work the same way as Odin: tiles address in AIOStreams, then sign in to AIOStreams as a Jellyfin server. Some of them draw every tile as a portrait picture.
- **Any app that takes Stremio addons** uses the ordinary address.
- **Fusion** is no longer developed. If you still have it, the studio makes a widget file for it under **Another app**. The collection builder in AIOMetadata can import that file too.

## 6. Change your setup later

You can always come back, switch rows on or off, and reorder them. When something you installed has changed, **Install** tells you what to do. It depends on where your build lives:

| Where it lives | After you change something |
| --- | --- |
| A link (Worker) | You get a **new link**, because the build is inside the link. Remove the old addon from your app and add the new link. |
| A fixed link (Worker and Gist) | The address **stays the same**. Save to the same Gist and your apps see the change within about 15 minutes. |
| Your GitHub | The address **stays the same**. Publish again to the same folder. |

If you expect to change things often, use one of the last two. Both need a free GitHub account, but whoever installs your address does not.

**Set up an address that never changes, with the Worker and a Gist**

1. The Worker from [step 4](#4-optional-personal-links-with-a-cloudflare-worker) must be running.
2. In the studio, go to **Install**, press **Change how it is hosted**, choose **A fixed link** and save. You need a GitHub token that is allowed to write Gists. The studio links to the right page.
3. Use the address the studio shows. It looks like `https://queued.<name>.workers.dev/g/<user>/<gist id>/manifest.json`.
4. To change the build, edit it in the studio and save to the same Gist.

**Open an installed build again.** In Stremio, press **Configure** next to the addon. A Worker address brings you back to the studio with that build loaded. For a Gist address you still need your own GitHub token to save changes, so nobody else can change it.

Your builds are also saved in the browser you made them in. To move to another device, use a share link or a backup file. If you added or renamed rows, apps may need a restart, or the addon removed and added again, before the new names show.

## 7. Edit the ready-made rows on your Mac

The curator changes the files of the repository on your own disk. It works in **Chrome** and **Edge**. Safari and Firefox cannot do this, because they do not let a web page write to a folder.

1. Get a copy of the repository on your Mac. The easiest way is [GitHub Desktop](https://desktop.github.com): choose **File**, then **Clone Repository**.
2. Open `https://<user>.github.io/<repo>/editor.html` in Chrome or Edge. Opening the file by double-clicking may not work, because browsers want a secure address for this.
3. Press the button to open a folder and choose the folder you cloned, the one that contains `catalogs_index.json`. Allow the browser to save changes.
4. Search for titles, arrange rows, and save.
5. In GitHub Desktop, look over the changes, write a short summary, press **Commit to main** and then **Push origin**.

If you prefer Terminal, step 5 is:

```sh
git pull --rebase --autostash
git add -A
git commit -m "Update rows"
git push
```

The daily update commits to the same repository, so fetch the latest version before you start editing. The site shows your changes a few minutes after the push.

To run everything on your own Mac, go to the folder in Terminal, run `python3 -m http.server 8080` and open `http://localhost:8080`.

## 8. Privacy

- Queued has no tracking and no accounts. Your builds are saved in your browser. Clearing the site data deletes them, so download a backup if they matter to you.
- AI, TMDB and RPDB keys are saved in your browser. Each is sent only to the service it belongs to.
- A GitHub token is kept until you close the tab and is sent only to GitHub. Use a fine-grained token that can reach a single repository.
- **Your RPDB key is part of your link when rating posters are on.** Anyone who has the link can read the key, and so can the app that uses it. The same is true for files you publish to GitHub. Leave RPDB off in anything you share.
- A PublicMetaDB key is also kept in your browser and sent only to PublicMetaDB.
- A Gist that serves as an addon can be read by anyone who has its address, also when it is marked as secret.
- A Worker link contains your whole build in readable form. It is packed, not encrypted.
- Posters, title searches and details are loaded from outside services, which can see your IP address, as with any website.

## 9. Limits

- **A Gist alone cannot be an addon.** A Gist has no folders, and Stremio asks for addresses such as `/catalog/movie/some-row.json`. Together with the Worker, a Gist gives you an address that never changes. Without a Worker, save your build on GitHub instead.
- **Rows that mix films and series** are listed under the kind most titles have, and under series when it is even. Some apps keep movies and series on separate pages, so you find the row on one of them. To choose yourself, tap the row and open **Advanced**. If your app hides some titles, split the row in two.
- **Publishing makes a snapshot.** Rows you published to GitHub stay as they were until you publish again. Worker links read the current rows each time.
- **Long links.** A Worker link grows with each title you add by hand, and some apps cut very long links. Merging library rows barely adds anything. For large hand-made builds, publish to GitHub.
- **Cloudflare's free plan** allows 100,000 requests a day, 10 ms of processing and 50 outgoing requests per request. When the daily limit is reached, links stop working until midnight UTC. A build can read at most 45 library rows in a single request. [Current limits](https://developers.cloudflare.com/workers/platform/limits/).
- **GitHub Pages** is meant for personal use, with a soft limit of 100 GB of traffic a month.
- Lists only. To play something, you need other addons in the same app.

## 10. When something does not work

| Problem | What to try |
| --- | --- |
| The site shows a 404 page | Check **Settings**, then **Pages**. The branch must be **main** with **/ (root)**, and the repository must be public. The first build takes a few minutes. |
| The addon installs but shows no rows | Open the address in your browser, then open one row, for example `https://<user>.github.io/<repo>/catalog/movie/<row>.json`. If that fails, run the update workflow once. |
| A change does not show up | GitHub and the apps keep copies for some minutes, sometimes longer. Wait, then remove the addon and add it again. |
| The update workflow fails with a permission error | Repeat steps 1 and 2 of [the daily update](#3-turn-on-the-daily-update). |
| The daily update stopped | GitHub pauses it after 60 days without activity. Enable it again in the **Actions** tab. |
| The Worker answers with an error about the catalog or index | `CATALOG_BASE` is wrong. It must be the address of the studio, with `https://` and without `/index.html`. If your site has its own domain, use that domain and not the `github.io` address. |
| "This link is damaged" | The link was cut off while copying. Copy it again with the button, or publish to GitHub for a shorter address. |
| Publishing says the token may not write | Edit the token on GitHub. It needs access to this repository, and **Contents** set to **Read and write**. |
| An RPDB poster is missing | RPDB does not have every title, and the key must be valid. Turn RPDB off to go back to normal posters. |
| No ratings | Add the [TMDB key](#add-ratings-with-a-free-tmdb-key-recommended) and run the update workflow. |
| The curator cannot open a folder | Use Chrome or Edge, and open the page from your site or from `localhost`. |

## 11. What is in the repository

| Path | What it is |
| --- | --- |
| `index.html`, `assets/` | The studio and its scripts |
| `editor.html` | The curator |
| `catalogs_index.json` | The list of rows, the categories, and the name of the addon |
| `catalog/<category>/<row>.json` | The titles in each row. Edit these. |
| `catalog/movie/`, `catalog/series/` | Generated copies at the addresses Stremio expects. Do not edit these. |
| `manifest.json`, `changelog.json` | Generated by the update script |
| `update_catalogs.py`, `.github/workflows/` | The daily update and the tests |
| `worker/` | The optional Cloudflare Worker |
| `docs/CONTRACT.md` | How the parts fit together, for developers |

There is nothing to build or install. To run the tests you need Node.js 22 or newer and Python 3:

```sh
npm test
python3 update_catalogs.py --check
```

The browser tests need [Playwright](https://playwright.dev) with Chromium. Each takes about a minute or less:

```sh
node tests/studio.e2e.mjs
node tests/preview.e2e.mjs
```

## Accepting tips

You can show a link where people can support your work. Tips are voluntary and never unlock anything. Two places use the same names, and both start out empty:

1. In `.github/FUNDING.yml`, remove the `#` in front of the services you use and fill in your names. GitHub then shows a **Sponsor** button on the repository. GitHub Sponsors only works after your [Sponsors profile](https://github.com/sponsors) is approved.
2. In `catalogs_index.json`, fill in `support` inside `addon`. The studio then shows its support link:

```json
"support": { "kofi": "your-kofi-name", "githubSponsors": "your-github-name" }
```

Use names, not web addresses. An empty name keeps the link hidden. Keep in mind that TMDB is free for non-commercial use only, as described [above](#add-ratings-with-a-free-tmdb-key-recommended).

## Credits

Details of titles come from Cinemeta, which is run by Stremio, and from TMDB if you use a key. Posters and backgrounds are links to Metahub and TMDB. Ratings come from TMDB. Which streaming service has a title comes from JustWatch, through TMDB.

This product uses the TMDB API but is not endorsed or certified by TMDB.

Service logos are trademarks of their owners and are used only to show which service a row is about. Where the logo files come from is listed in `QueuedTiles.CREDITS` in `assets/tiles.js`.

Queued is not affiliated with Stremio, AIOStreams, Odin, Nuvio, Jellyfin, Fusion, IMDb, TMDB, RPDB, MDBList, Cloudflare or GitHub. Names and pictures belong to their owners.

The code is available under the [MIT licence](LICENSE). Included third-party files are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
