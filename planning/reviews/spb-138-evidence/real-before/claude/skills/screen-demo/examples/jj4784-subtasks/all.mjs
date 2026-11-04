// node all.mjs [name-filter]  — records every JJ4784 subtask demo into FOLDER.
import { demo } from "./common.mjs";

const WL = "/SalesQuotation/RFQ_Worklist?role=SalesAssociate";
const only = process.argv[2];
const videos = [];
const add = (name, body) => videos.push([name, body]);

// ---------------------------------------------------------------- JJ4784-65 RFQ Worklist
add("jj4784-66-1-filter-and-sort", async (d, h) => {
  await d.go(WL, "JJ4784-66 · Every column on the RFQ Worklist can be filtered and sorted");
  await d.wait(3500);
  await d.caption("Filter by Quote Item No.: type 20");
  await h.filter("fltQuoteItemNo", "20");
  await d.wait(2500);
  await h.clearFilter("fltQuoteItemNo");
  await d.caption("Filter by Vendor Name: “north”");
  await h.filter("fltVendorName", "north");
  await d.wait(2500);
  await h.clearFilter("fltVendorName");
  await d.caption("Filter by Status: pick Awarded");
  await h.statusFilter("Awarded");
  await d.wait(2500);
  await d.go(WL, "Sort: click a column header (RFQ No.) once for ascending…");
  await h.sortBy("RFQ No.");
  await d.wait(2500);
  await d.caption("…and again for descending");
  await h.sortBy("RFQ No.");
  await d.wait(2500);
  await d.caption("Sort by Response Due Date");
  await h.sortBy("Response Due Date");
  await d.wait(3000);
});

add("jj4784-67-1-search", async (d, h) => {
  await d.go(WL, "JJ4784-67 · The search box looks across description, vendor and requester");
  await d.wait(3500);
  await d.caption("Search a description word: “flange”");
  await h.filter("fltSearch", "flange");
  await d.wait(2800);
  await d.caption("Search a vendor: “redline”");
  await h.filter("fltSearch", "redline");
  await d.wait(2800);
  await d.caption("Search a requester: “casey”");
  await h.filter("fltSearch", "casey");
  await d.wait(2800);
  await d.caption("Nothing matches: the grid says so");
  await h.filter("fltSearch", "zzzz");
  await d.wait(3000);
});

add("jj4784-68-1-create-new-rfq", async (d, h) => {
  await d.go(WL, "JJ4784-68 · Create new RFQ, straight from the worklist");
  await d.wait(3000);
  await d.click("btnCreateRFQ");
  await d.caption("Same Request quotes popup as on a quote, with a Quote picker added at the top");
  await d.wait(3500);
  await d.caption("Send with nothing picked: every missing piece is called out");
  await d.click("btnSendRFQRequest", { inModal: true });
  await d.wait(3500);
  await d.caption("Pick a quote: its lines become the choices");
  await d.pick("cbQuote", "31877");
  await h.pickNth("cbQuoteLines", [0, 1]);
  await d.wait(1500);
  await d.caption("Change the quote: the lines picked from the old quote are cleared");
  await d.pick("cbQuote", "31870");
  await d.wait(3000);
  await d.caption("Pick a line and a vendor, send to purchasing");
  await h.pickNth("cbQuoteLines", [0]);
  await d.pick("cbVendors");
  await h.sendMethod("Send to purchasing");
  await d.click("btnSendRFQRequest", { inModal: true });
  await d.wait(3000);
  await d.ok();
  await d.caption("The new request is at the top of the worklist");
  await d.wait(3500);
});

add("jj4784-69-1-summary-boxes", async (d, h) => {
  await d.go(WL, "JJ4784-69 · Summary boxes: Total (last 30 days), Pending, Awarded, Closed / Regretted");
  await d.wait(4000);
  await d.caption("Click Pending: the grid shows only lines waiting on a vendor");
  await d.click("cntCardPending");
  await d.wait(3000);
  await d.caption("Click Awarded");
  await d.click("cntCardAwarded");
  await d.wait(3000);
  await d.caption("Click Closed / Regretted");
  await d.click("cntCardClosedRegretted");
  await d.wait(3000);
  await d.caption("Click Total (last 30 days)");
  await d.click("cntCardLast30Days");
  await d.wait(3000);
  await d.caption("Show all clears the box filter");
  await d.click("btnShowAll");
  await d.wait(3000);
  await d.caption("In the app the boxes recount every time the worklist reopens (after a send, save or award). This test copy keeps its first counts, so check that part in the app");
  await d.wait(7000);
});

// ---------------------------------------------------------------- JJ4784-60 Create an RFQ
add("jj4784-71-1-send-to-purchasing", async (d, h) => {
  await d.go("/SalesQuotation/Homepage?role=SalesAssociate", "JJ4784-71 · A salesperson sends quote lines to purchasing");
  await d.wait(3000);
  await d.click("cntTileRFQWorklist");
  await d.caption("Create new RFQ (the quote page's Request quotes button opens the same popup)");
  await d.wait(2500);
  await d.click("btnCreateRFQ");
  await d.pick("cbQuote", "31877");
  await h.pickNth("cbQuoteLines", [0, 1]);
  await d.pick("cbVendors");
  await d.caption("Choose “Send to purchasing” instead of emailing the vendors");
  await h.sendMethod("Send to purchasing");
  await d.wait(2000);
  await d.click("btnSendRFQRequest", { inModal: true });
  await d.caption("One request per vendor, holding every picked line, on the worklist as Drafts");
  await d.wait(3500);
  await d.ok();
  await d.wait(3000);
});

add("jj4784-71-2-purchasing-user", async (d, h) => {
  await d.go("/SalesQuotation/Homepage?role=Purchasing", "JJ4784-71 · Signed in as purchasing: only the RFQ Worklist tile, no My Quotes");
  await d.wait(4000);
  await d.click("cntTileRFQWorklist");
  await d.caption("Purchasing works the shared worklist");
  await d.wait(3000);
  await d.caption("A Draft request has “Email to vendor”");
  await d.dbl(h.row("Draft"));
  await d.wait(3000);
  await d.click("btnEmailVendor", { inModal: true });
  await d.caption("This test copy has no email account, so it stops here. In the app the vendor is emailed and the lines go to Pending Response");
  await d.wait(6000);
  await d.ok();
  await d.click("btnCloseRFQItem", { inModal: true });
  await d.caption("A request already emailed shows no Email to vendor button");
  await d.dbl(h.row("Pending Response"));
  await d.wait(4000);
});

add("jj4784-72-1-email-vendors", async (d, h) => {
  await d.go(WL, "JJ4784-72 · Email the request straight to the vendors");
  await d.wait(3000);
  await d.click("btnCreateRFQ");
  await d.pick("cbQuote", "31877");
  await h.pickNth("cbQuoteLines", [0]);
  await d.caption("Pick a vendor with no email address (Summit Alloy), leave “Email the vendors now”, Send");
  await d.pick("cbVendors", "Summit");
  await d.wait(1500);
  await d.click("btnSendRFQRequest", { inModal: true });
  await d.caption("Blocked: the popup names the vendors with no email. Nothing is created");
  await d.wait(4500);
  await d.caption("Swap to a vendor that has an email and Send again");
  await d.modal().locator(".mx-name-cbVendors .widget-combobox-input-container").click();
  await d.wait(500);
  await d.page.locator(".widget-combobox-item:not(.widget-combobox-menu-header):visible", { hasText: "Summit" }).first().click();
  await d.wait(400);
  await d.page.locator(".widget-combobox-item:not(.widget-combobox-menu-header):visible", { hasText: "Northgate" }).first().click();
  await d.page.keyboard.press("Escape");
  await d.modal().locator(".modal-header").click();
  await d.wait(800);
  await d.click("btnSendRFQRequest", { inModal: true });
  await d.caption("This test copy has no outgoing email account, so it warns and keeps the popup open. In the app each vendor gets one email with every line and the reply-by date");
  await d.wait(7000);
});

add("jj4784-73-1-change-quote-line", async (d, h) => {
  await d.go(WL, "JJ4784-73 · Change which quote line an RFQ line is for");
  await d.wait(2500);
  await d.caption("First, a request for two lines of quote 31877, sent to purchasing (a Draft)");
  await h.newRequest({ lines: [0, 1] });
  await d.ok();
  await d.dbl(h.row("5013"));
  await d.caption("On a Draft, the Quote line can be changed. Only lines of the same quote are offered");
  await d.modal().locator(".mx-name-cbQuoteLine .widget-combobox-input-container").click();
  await d.wait(3500);
  await d.caption("Pick line 20, which this request already has, and Save");
  await d.page.locator(".widget-combobox-item:not(.widget-combobox-menu-header):visible", { hasText: "20 " }).first().click();
  await d.wait(1500);
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.caption("Refused: that quote line is already on this request");
  await d.wait(4000);
  await d.caption("Pick line 30 instead: the RFQ item number follows it");
  await d.modal().locator(".mx-name-cbQuoteLine .widget-combobox-input-container").click();
  await d.wait(600);
  await d.page.locator(".widget-combobox-item:not(.widget-combobox-menu-header):visible", { hasText: "30 " }).first().click();
  await d.wait(2500);
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.caption("Saved: the worklist shows RFQ 5013 with lines 20 and 30");
  await d.wait(4000);
  await d.caption("Once a request has been sent, its quote line is fixed (changing a sent RFQ is JJ4784-62)");
  await d.dbl(h.row("Pending Response"));
  await d.wait(4500);
});

add("jj4784-75-1-new-vendor", async (d, h) => {
  await d.go(WL, "JJ4784-75 · Pick an existing vendor, or add a new one with minimal details");
  await d.wait(3000);
  await d.click("btnCreateRFQ");
  await d.pick("cbQuote", "31877");
  await h.pickNth("cbQuoteLines", [0]);
  await d.caption("Existing vendors are listed by name and number, with a search");
  await d.modal().locator(".mx-name-cbVendors .widget-combobox-input-container").click();
  await d.wait(3500);
  await d.page.keyboard.press("Escape");
  await d.modal().locator(".modal-header").click();
  await d.caption("New vendor opens a small popup: name, contact, email");
  await d.click("btnNewVendor", { inModal: true });
  await d.wait(2500);
  await d.caption("Save empty: name and email are required");
  await d.click("btnSaveVendor", { inModal: true });
  await d.wait(3000);
  await d.caption("A name that already exists, and an email that isn't one, are both caught");
  await h.field("tbVendorName", "lakeside metals");
  await h.field("tbEmail", "not-an-email");
  await d.click("btnSaveVendor", { inModal: true });
  await d.wait(4000);
  await d.caption("Fill it in properly and Save");
  await h.field("tbVendorName", "Prairie Tube Supply");
  await h.field("tbContactName", "Sam Example");
  await h.field("tbEmail", "sam.example@example.com");
  await d.click("btnSaveVendor", { inModal: true });
  await d.caption("Back on Request quotes, the new vendor is already picked");
  await d.wait(4000);
  await d.caption("Cancel on the New vendor popup stores nothing");
  await d.click("btnNewVendor", { inModal: true });
  await h.field("tbVendorName", "Not Kept Ltd");
  await d.click("btnCancelVendor", { inModal: true });
  await d.modal().locator(".mx-name-cbVendors .widget-combobox-input-container").click();
  await d.wait(4000);
});

add("jj4784-76-1-documents", async (d, h) => {
  await d.go(WL, "JJ4784-76 · Store the vendor's quote and other documents on the RFQ");
  await d.wait(3000);
  await d.dbl(h.row("5003"));
  await d.caption("Each RFQ (one per vendor) has a Documents area: drag files in, or drop an Outlook email to keep its attachments");
  await d.wait(5000);
  await d.modal().locator(".mx-name-fuRFQFiles").first().scrollIntoViewIfNeeded().catch(() => {});
  await d.caption("Files show in a list to download or remove. They belong to this vendor's RFQ only, not the other vendors' for the same quote");
  await d.wait(5000);
  await d.caption("This test copy can't store real files, so try an upload in the app after the port");
  await d.wait(4500);
});

add("jj4784-77-1-statuses", async (d, h) => {
  await d.go(WL, "JJ4784-77 · Status: Draft → Pending Response → Under Evaluation → Awarded (or Cancelled)");
  await d.wait(4500);
  await d.caption("Waiting = Draft or Pending Response · Accepted = Awarded · Closed = Cancelled");
  await d.wait(4500);
  await d.caption("A Pending Response line: save the vendor's price…");
  await d.dbl(h.row("Pending Response"));
  await h.field("tbPrice", "4.20");
  await h.field("tbLeadTime", "10");
  await d.pick("cbLeadTimeUOM", "Days");
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.caption("…and it moves to Under Evaluation");
  await d.wait(4000);
  await d.caption("Open it again: Award is now offered");
  await d.dbl(h.row("Under Evaluation"));
  await d.wait(3000);
  await d.click("btnAwardRFQItem", { inModal: true });
  await d.wait(3500);
  await d.ok();
  await d.caption("Awarded. An awarded line opens read-only");
  await d.dbl(h.row("Awarded"));
  await d.wait(4000);
  await d.click("btnCloseRFQItem", { inModal: true });
  await d.caption("Cancelling or regretting with a reason comes with JJ4784-63 (close an RFQ)");
  await d.wait(4500);
});

add("jj4784-78-1-internal-notes", async (d, h) => {
  await d.go(WL, "JJ4784-78 · Internal notes on an RFQ, for when pricing comes back");
  await d.wait(3000);
  await d.dbl(h.row("5003"));
  await d.caption("Notes are for people in the app only. They never go in the vendor's email");
  await d.wait(4000);
  await d.caption("Add to the note and Save");
  const area = d.modal().locator(".mx-name-taInternalNotes textarea");
  await area.click();
  await area.press("End");
  await area.pressSequentially(" Vendor confirmed they can ship half in 2 weeks.", { delay: 40 });
  await d.wait(1200);
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.wait(2000);
  await d.caption("Reopen it: the note is kept");
  await d.dbl(h.row("5003"));
  await d.wait(5000);
});

add("jj4784-79-1-pricing-and-lead-time", async (d, h) => {
  await d.go(WL, "JJ4784-79 · Enter the vendor's price and lead time, and save");
  await d.wait(3000);
  await d.caption("Quote 31877 line 10 was asked of two vendors (RFQ 5001 and 5002); one has priced it: Responses Received 1 of 2");
  await h.scrollGrid("right");
  await d.wait(5000);
  await d.dbl(h.row("Pending Response"));
  await d.caption("Price on its own isn't enough: lead time is needed too");
  await h.field("tbPrice", "4.10");
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.wait(3500);
  await d.caption("A negative price or lead time is refused, and a lead time needs a unit");
  await h.field("tbPrice", "-1");
  await h.field("tbLeadTime", "12");
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.wait(4500);
  await d.caption("Correct it: 4.10, 12 days, Save");
  await h.field("tbPrice", "4.10");
  await d.pick("cbLeadTimeUOM", "Days");
  await d.click("btnSaveRFQItem", { inModal: true });
  await d.caption("Saved: RFQ 5001 is Under Evaluation, and Responses Received is now 2 of 2 for both vendors");
  await d.wait(1500);
  await h.scrollGrid("right");
  await d.wait(5000);
  await d.caption("Reopen: price and lead time are kept");
  await d.dbl(h.row("5001"));
  await d.wait(4500);
});

for (const [name, body] of videos) {
  if (only && !name.includes(only)) continue;
  await demo(name, body);
}
