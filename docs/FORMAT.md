# Building one Orchard Street part

Each ticket assigns one new file, `parts/<item_id>.json`. The ticket's `spec` in `desk/items/<item_id>.json` gives its named socket, placement, allowable dimensions, structural family and quality limits. The three-dimensional viewer and the checker expand the same recipe into the same members.

## Authoring coordinates

Use metres. Positive X runs along Orchard toward Delancey, positive Y points up and positive Z points from the Orchard façade into the street. The ticket gives its socket's absolute position in `spec.anchor.at`. Supply a three-component local adjustment in `offset_m`. The sum of these vectors places the recipe. A second contact, where specified, has its own target and allowed gap.

| Input | How to choose it |
| --- | --- |
| `slot` | Copy the ticket ID. |
| `anchor` | Copy `spec.anchor.name`. |
| `offset_m` | Start with `[0,0,0]`. The length of this vector must fit `spec.tolerance_m`. |
| `width_m`, `height_m`, `depth_m` | Pick positive numbers from the three ranges in `spec.ranges`. The drawn members, including caps and rail gauge, must also fit the world-space envelope. |
| `divisions` | Choose an integer. The range fixes the recipe's available repetition count. The quality floor sets a minimum and, for some tickets, a maximum pitch. |
| `gauge_m` | Choose a section size in its range. Inspect joints, openness and mounting after changing gauge. |
| `profile` | Choose one of `spec.profiles`. A profile changes details such as a rail course, crown, framing or joint rhythm. |

All nine keys are required. The four metre-valued fields contain JSON numbers, and `offset_m` contains three numbers. Use plain UTF-8 JSON up to 4,096 bytes. Duplicate keys, unknown keys, missing fields, non-finite numbers and nested values outside the schema fail validation. The accepted 103 Orchard lower balcony retains its original eight-field family, dimensions, fabrication counts and blackened-iron finish. Any replacement for that particular slot uses the same eight fields. The checker automatically selects the trusted replacement anchor, envelope and rear wall tie. The published historical file keeps its original mounting.

## Check and submit

1. Open the ticket on the work desk. Read its needs, summary, attachment and numeric limits. Inspect its outline on the street.
2. Create the assigned part. Compare its overall profile, repeated members and openings against the surrounding architecture. Preview your JSON with **Preview a part**.
3. Run `node tools/desk-check/local.mjs parts/<item_id>.json` with Node 22.18 or newer. The local check reads the current checkout's ticket, building solids and accepted neighbours. After a new neighbouring part lands, check against the updated checkout.
4. Submit the single assigned file through the desk. CI verifies the PR change and receipt, then reads the approved base revision's configuration and code to check the extracted data. A passing automatic ticket follows the desk's merge process.

The [quality floor](QUALITY.md) describes the measured structure, spacing, fit and difference tests.
