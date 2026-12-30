# ATD NYE Content Command Centre

## Put it online

1. **GitHub:** create a new repository and set it to **Private** (it holds crew names and the plan).
2. Unzip this package. Open the folder, select **everything inside it**, and drag it into the repository with "Add file > Upload files". `netlify.toml` must sit at the top level, not inside another folder. Commit.
3. **Netlify:** "Add new project" (or "Add new site") > import from GitHub > choose the repository. Leave the build settings as they are.
4. Add an environment variable before you deploy:
   - Key: `SITE_PASSWORD`
   - Value: the password your team will use, 8 characters or more. Longer is safer.
5. Deploy. Open the link, enter the password, and the plan is there.

If the page says "Set SITE_PASSWORD in Netlify", add the variable under the project's environment variables, then deploy again.

Dragging the folder straight onto Netlify, without GitHub, will show the page but nothing will load or save.

## Good to know

- Everyone with the password sees and edits the same plan. Other people's changes appear within about 10 seconds.
- The password lasts 30 days on each device. Changing `SITE_PASSWORD` and deploying again signs everyone out.
- The plan is kept in Netlify Blobs, separately from these files. Uploading new files does not change or erase it.
- `data/start.mjs` is only used once, the very first time the site opens. Editing it later does nothing.
- One safety copy is kept for each hour in which something changed, in the `nye-backups` store under Blobs in Netlify.
- This is a separate copy from the one in Claude. Changes made in one do not appear in the other.

## Changing the page later

Replace `public/index.html` in GitHub. Netlify puts the new version live by itself.

## Files

| File | What it does |
| --- | --- |
| `public/index.html` | The page |
| `public/store.js` | Password box, loading and saving |
| `public/exceljs.min.js` | Makes the Excel export |
| `netlify/functions/api.mjs` | Checks the password and stores the plan |
| `data/start.mjs` | The starting content |
| `netlify.toml`, `package.json` | Settings for Netlify |
