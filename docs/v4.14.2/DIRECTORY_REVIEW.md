# Corrected Home Cell directory — review notes

Source: CORRECTED HOME CELL (1).docx supplied by the church. 66 source rows, 11 groups. Canonical area names retain the established app names (including Agbowo-UI and Sango-Apete).

## Main differences from the existing source directory

- Ososami Homecell is new in this document, with its address, leader and team details. It is placed under Alakia Zone because that is the table group in the supplied document. Please verify that grouping with the church if necessary.
- Ibadan Central Hospital Homecell is not listed in the new document. It is retained with its existing identity and history. It is not renamed to Ososami. On the original seeded database, that means 67 retained cells in total, of which 66 are in the new document.
- Felele explicitly contains an `Edit:` address. The update uses `8, Bode Williams Street Scout Camp Challenge`. The earlier address remains visible in the source CSV's `source_address` column.
- The merged Area Leader entries now also populate Awotan and Ajibose's directory rows, whose previous seed had empty Area Leader details.
- All other matched contact details already agree with the previous source, after normalizing spacing.

## Numbers requiring confirmation

The document's text is retained exactly; no missing digits were invented:

| Cell | Entry | Source number | Issue |
|---|---|---|---|
| Alakia | Treasurer | 080703982630 | 12 digits |
| Gbanda | Cell Leader | 0806398088 | 10 digits |
| Jericho | Assistant | 070800014277 | 12 digits |
| Akobo 1 | Assistant | 080556779 | 9 digits |
| Iyana Bodija | Cell Leader | 08068783506 | Labelled 2020 in the source; confirm it is still current |
| Sango-Apete group | Area Leader | Not supplied | Source includes a Phone number label without a number |

Alalubosa lists the same number for assistant and treasurer. Eleyele 1 repeats a leader number for the treasurer. These were not silently changed; shared household numbers may be intentional.

## Existing live edits

The migration compares nonblank values against the old seed. It updates old/empty values but keeps conflicting local edits for review. Blank document fields do not delete anything. The final SQL result has a `warnings` list naming fields that were retained. Compare them with `CORRECTED_HOME_CELL_SOURCE.csv`, then use Edit details or Edit directions in the app if a deliberate replacement is needed.

Missing or ambiguous existing cell/area matches abort the whole import. The script never guesses a cell's identity from its position in the document. Inactive cells stay inactive. Reapplying the import does not overwrite edits made after import.

Names/phones here are directory contacts. Login usernames, PINs, passwords, Auth user identities and role assignments are not updated from a Word document. Create or reassign login access separately through Leadership Accounts after confirming the person.
