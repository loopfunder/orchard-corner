# The quality floor at walking distance

Stand under the first iron landing. Its deck spans two windows, its braces carry the front edge and the light passes between the pickets. The recorded design uses a 3.69 m span, a 0.91 m projection, a 0.94 m rail, 18 front intervals, four side intervals per return and 31 deck bars. Those choices produce 69 visible members across five structural roles. A broad platform box would lose the deck openings, rail rhythm and load path. No protocol field can supply arbitrary meshes, lettering or texture URLs.

| Open-ticket tier | Members | Triangles | Structural roles | Minimum shape distance |
| --- | --- | --- | --- | --- |
| Starter | 6–72 | 72–864 | 3 or more | 0.012 |
| Standard | 12–144 | 144–1,728 | 4 or more | 0.016 |
| Showcase | 20–256 | 240–3,072 | 5 or more | 0.020 |

All open tickets allow a maximum 10 mm displacement of the primary fixing. Stair upper shoes allow up to 35 mm of surface gap at their second fixing. A balcony's front intervals must be at most 0.23 m wide. Stairs and the drop ladder allow at most 0.29 m rise per interval. Ticket-specific minimum divisions depend on what repeats, from three intervals in some joinery to 36 dentils along the cornice. The exact ranges are in each base ticket. A showcase façade can support many more members than a starter sill.

## Three checked examples

| Slot | Fitted result | Rejected attempt |
| --- | --- | --- |
| Level-three sill, starter | A 1.34 m ledge with a 0.214 m projection and five corbels makes eleven members across five roles. | Two corbels fit the file format. The ticket needs at least four. |
| Street mailbox, standard | A 0.53 m case with a 12-segment hood, 27 mm sections and a high mouth makes 18 members across six roles. | Copying the slot preview gives distance 0.00000 against a required 0.016. |
| Street tree, showcase | A 3.60 m trunk supporting 13 boughs with turning sprays makes 67 members across five roles. | A four-bough crown falls three below the seven-division minimum. |

The executable designs are in `tests/fixtures/`. The test suite pairs each with its rejected variant.

## Design and fit

Each family supplies the construction appropriate to the feature. For example, a stair expands into stringers, rails, newels, individual treads and nosings. A façade bay has separate reveals, sash, muntins, meeting rails and projecting sills. Dimensions, gauge, repetition and profile change the resulting geometry. The ticket's `spec.limits` controls the permissible member count, minimum role count, minimum divisions and minimum shape distance. Each box contributes twelve triangles.

The checker computes the full oriented box for every drawn member. It measures the distance from each named socket to the nearest member surface, and checks all three extents against the ticket's world-space envelope. A mounting offset must also be within the socket's Euclidean tolerance. Where a maximum spacing is specified, the checker divides the ticket's named axis by the interval count. Every limit includes its endpoints.

A broad test discards disjoint world-space bounds. The geometry check tests each remaining pair on up to 15 separating axes, including the cross products of their edge directions. A face-to-face joint is allowed. Overlap greater than 0.000001 m on every separating axis fails. The same test runs against the retained building and street solids and every neighbouring accepted part. Window or railing openings stay open because contributed pieces are checked member by member.

## Difference from the outline and neighbouring parts

Changing only the socket, file order, colour or a uniform scale preserves the same measured design. The checker compares the candidate with the slot's preview geometry and with each accepted part. It takes the largest of three numbers.

1. The Hellinger distance between the proportions of structural roles.
2. The absolute difference in member counts divided by the larger count.
3. A mean relative difference over 64 measurements. Length, narrower section, broader section and distance to the centre each contribute 16 evenly sampled quantiles. Members are normalized by the diagonal of the overall bounds. Each difference uses the larger normalized measurement, with a 0.002 denominator floor.

The preview must clear the ticket's minimum distance. A pair of accepted designs must clear the larger of their two ticket minima. A near-copy rejection names the other piece and reports both the measured and required distance. These measurements approximate visual similarity. Different designs can have identical feature distributions.

## Work budgets and history

One candidate is at most 4,096 UTF-8 bytes. Its JSON has at most two nesting levels. The supported block holds up to 96 accepted pieces, 384 rendered members per piece and 1,024 static collision boxes in a file of at most 256 KiB. A full candidate check therefore begins with at most 36,864 neighbouring members and 1,024 scene solids. Separate bounding boxes prune the potential member pairs before the oriented checks.

The approved base checkout's `desk/legacy.json` records the original `orchard-balcony` and a SHA-256 digest of its exact file. The published catalogue keeps that installation at its original coordinates. Its underside and rear members penetrate some conservative window, stringcourse and shop bounds used by the new checker. It falls below the new collision floor. All new submissions, including any future submission to a reopened historic ID, receive the current check. Every new neighbour must clear the installed balcony. If the original is removed, the reopened ticket uses a separate wall tie at [15.5601, 4.04, 0.0225] m and a rear stringer at Z = 0.405 m. One checked replacement uses a 3.64 m span, 0.897 m projection, 20 front intervals and 32 grate bars. The tie clears the stonework while holding the landing at the flight. Its 75 members and six roles satisfy the current floor. The historical digest is reserved for the installation at its original coordinates.

See the [file format and local checker](FORMAT.md). To verify the assembled catalogue including historical work, run `node tools/publish-parts.mjs`. Run the project suite with `npm test`.
