<!--
Example capture from the canonical internal-tool correction proof.
Captured after approving v3 (rev 2), before the deliberate post-approval edit.
Regenerate by following examples/support-console/README.md.
-->

> **Example capture:** this file reproduces the handoff returned after approving v3 (rev 2) in the canonical support-console correction proof. It is documentation, not a live approval state.

# Implementation handoff: Support console review queue

Use the approved wireframe scene as the source of truth. Do not ask the user to restate the design unless a requirement is missing. Preserve labels, names, layout intent, semantic roles, and manual edits.

Approved version: v3 · rev 2
Version note: connect assignment and escalation corrections

## Summary
# Support console review queue
template: desktop; kind: ui-wireframe; rev: 2
nodes: 29; edges: 4
- screen: group/screen.desktop “Support console” @ 0,0 1440×900
- chrome: box/browser.chrome “Support console — operations” @ 0,0 1440×40
- header: box/navigation.header @ 0,40 1440×64
- brand: text/doc.title “Support console” @ 24,52 180×32
- search: box/input “Search tickets, customers, IDs” @ 264,52 420×40
- openCount: box/card “18 open” @ 1216,52 160×40
- sidebar: box/navigation.sidebar @ 0,104 224×716
- navAll: box/navigation.item “All open” @ 16,124 192×40
- navReview: box/navigation.item “Review queue” @ 16,172 192×40
- navEscalations: box/navigation.item “Escalations” @ 16,220 192×40
- queuePanel: box/list “Review queue” @ 240,120 400×660
- queueTitle: text/doc.title “Review queue” @ 256,136 180×24
- ticket1: box/card “TCK-1042 · Invoice discrepancy” @ 256,168 368×92
- ticket2: box/card “TCK-1043 · SSO login loop” @ 256,276 368×92
- ticket3: box/card “TCK-1044 · Export missing rows” @ 256,384 368×92
- detailPanel: box/content.panel “Ticket detail” @ 664,120 456×660
- subject: text/doc.title “Invoice discrepancy” @ 688,148 300×32
- priority: box/dropdown “High” @ 996,148 100×36
- description: text/text.block “Customer reports a duplicated invoice line after the annual plan renewal.” @ 688,196 408×96
- ownerSelect: box/dropdown “Owner: Unassigned” @ 688,420 180×40
- tier2Target: box/card “Tier 2 support” @ 884,420 188×40
- assignBtn: box/button “Assign” @ 688,704 128×44
- escalateBtn: box/button “Escalate to Tier 2” @ 832,704 176×44
- closeBtn: box/button “Close” @ 1024,704 72×44
- contextPanel: box/section “Customer context” @ 1144,120 232×660
- customerName: text/doc.title “Acme Manufacturing” @ 1160,148 184×28
- customerMeta: text/text.block “Enterprise plan
US-East · 14 seats” @ 1160,188 184×80
- sla: box/card “SLA 02:14 remaining” @ 1160,296 184×44
- historyCard: box/card “Recent tickets
Billing export · SSO access” @ 1160,356 184×140
- selectFlow: arrow/ui.selects ticket1 -> detailPanel
- contextFlow: arrow/ui.displays detailPanel -> contextPanel
- assignFlow: arrow/ui.assigns assignBtn -> ownerSelect
- escalateFlow: arrow/ui.escalates escalateBtn -> tier2Target

## Unresolved questions
- None recorded.

## Wireframe scene (.wf)
```wf
!wf 1
a|a1|ui-wireframe|desktop|ready|2|Support console review queue|createdBy=agent|importedVia=scene-import|updatedBy=agent
d|source=agent|confidence=.8
n|screen|group|0|0|1440|900|screen.desktop|Support console||1
n|chrome|box|0|0|1440|40|browser.chrome|Support console — operations|screen|2
n|header|box|0|40|1440|64|navigation.header||screen|2
n|brand|text|24|52|180|32|doc.title|Support console|screen|13
n|search|box|264|52|420|40|input|Search tickets, customers, IDs|screen|14
n|openCount|box|1216|52|160|40|card|18 open|screen|15
n|sidebar|box|0|104|224|716|navigation.sidebar||screen|2
n|navAll|box|16|124|192|40|navigation.item|All open|screen|17
n|navReview|box|16|172|192|40|navigation.item|Review queue|screen|18
n|navEscalations|box|16|220|192|40|navigation.item|Escalations|screen|19
n|queuePanel|box|240|120|400|660|list|Review queue|screen|2
n|queueTitle|text|256|136|180|24|doc.title|Review queue|screen|21
n|ticket1|box|256|168|368|92|card|TCK-1042 · Invoice discrepancy|screen|22
n|ticket2|box|256|276|368|92|card|TCK-1043 · SSO login loop|screen|23
n|ticket3|box|256|384|368|92|card|TCK-1044 · Export missing rows|screen|24
n|detailPanel|box|664|120|456|660|content.panel|Ticket detail|screen|2
n|subject|text|688|148|300|32|doc.title|Invoice discrepancy|screen|26
n|priority|box|996|148|100|36|dropdown|High|screen|27
n|description|text|688|196|408|96|text.block|Customer reports a duplicated invoice line after the annual plan renewal.|screen|28
n|ownerSelect|box|688|420|180|40|dropdown|Owner: Unassigned|screen|29
n|tier2Target|box|884|420|188|40|card|Tier 2 support|screen|30
n|assignBtn|box|688|704|128|44|button|Assign|screen|31
n|escalateBtn|box|832|704|176|44|button|Escalate to Tier 2|screen|32
n|closeBtn|box|1024|704|72|44|button|Close|screen|33
n|contextPanel|box|1144|120|232|660|section|Customer context|screen|2
n|customerName|text|1160|148|184|28|doc.title|Acme Manufacturing|screen|35
n|customerMeta|text|1160|188|184|80|text.block|Enterprise plan\nUS-East · 14 seats|screen|36
n|sla|box|1160|296|184|44|card|SLA 02:14 remaining|screen|37
n|historyCard|box|1160|356|184|140|card|Recent tickets\nBilling export · SSO access|screen|38
e|selectFlow|arrow|ticket1|detailPanel|ui.selects|opens ticket
e|contextFlow|arrow|detailPanel|contextPanel|ui.displays|customer context
e|assignFlow|arrow|assignBtn|ownerSelect|ui.assigns|assigns owner|status=refined
e|escalateFlow|arrow|escalateBtn|tier2Target|ui.escalates|escalates to tier 2|status=refined
```
