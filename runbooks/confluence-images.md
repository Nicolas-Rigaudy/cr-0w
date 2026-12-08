# Confluence page with images

The Atlassian MCP creates and updates pages but cannot attach files. Use it for the text, then the REST v1 API with the token from `local/confluence.yaml` (keyring service in `keyring`, see service-tokens.md).

1. Create the page with the MCP (`createConfluencePage`, markdown). Put a placeholder paragraph where each image goes, e.g. `(schéma)`.
2. Upload each PNG: `POST https://api.atlassian.com/ex/confluence/<cloud_id>/wiki/rest/api/content/<page_id>/child/attachment`, multipart field `file`, header `X-Atlassian-Token: no-check`, Basic auth `user:token`.
3. `GET .../content/<page_id>?expand=body.storage,version`, replace each placeholder with
   `<p><ac:image ac:width="1600"><ri:attachment ri:filename="<name>.png" /></ac:image></p>`,
   then `PUT .../content/<page_id>` with `version.number + 1` and the storage body.
4. Verify: `GET ...?expand=body.view` lists one `<img src=".../download/attachments/<page_id>/<name>.png">` per image.

Use `bin/crow_confluence.py` (`conf()`) and `bin/crow_lib.secret_lookup` for config and token. Re-upload the same filename to replace an image (Confluence keeps versions).

## Same API: banners and moves (page review)
- Info banner on someone else's page: prepend `<ac:structured-macro ac:name="info"><ac:rich-text-body>...</ac:rich-text-body></ac:structured-macro>` to the storage body, PUT with `version.number + 1` and `minorEdit: true`. Never touch their content.
- Move a page (and its children) under a page or folder: `PUT .../content/<page_id>/move/append/<target_id>`. Works with a folder id. Verify with `?expand=ancestors`. Content and links are unchanged.
- Before archiving "empty" pages, check `?expand=body.storage,children.attachment`: count `<ac:image` and `structured-macro`. Pages with images or boards are rarely empty.
- Archive folder and review note paths: `local/runbooks/` if any.
