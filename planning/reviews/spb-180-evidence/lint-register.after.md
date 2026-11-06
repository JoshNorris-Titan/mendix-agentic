# Lint register

WebCoQuote's (the Sales app's) turned-off lint rules and accepted findings, each with why it is
right as it is. Started on 2026-11-04 (SPB-138) from `.claude\lint-rules\README.md`, which was
copied from Titan Time when this workspace was set up: its accepted findings, open items and
history named Titan Time's elements (`Main.ApprovalToken`, `Main.Anonymous`, ...), not this app's,
so none of them carry over. Run lint with the command `lint-register.mjs --command` prints; a run
counts only when its catalog line says full mode.

## Turned-off rules

| Rule | File | Reason |
| --- | --- | --- |
| CONV010 | conv010_act_microflow_content.star.off | House rule ("ACT_ contains only UI actions") that Titan Time's codebase never followed; turned off with the rest of the copied set. Turn it back on (rename to `.star`) if Sales should follow it. |
| QUAL004 | orphaned_elements.star.off | It can't see page-to-page or page-to-data-source edges, so it calls live `DS_*` microflows and reachable pages orphaned; its findings are nearly all false. |
| QUAL002 | missing_documentation.star.off | Sales has never documented its entities or microflows (113 findings on the first run), so the rule only says 'everything'. Turned off by Josh (SPB-169, 2026-11-05). |
| CONV006 | conv006_no_create_delete_rights.star.off | Titan Time house rule. Sales grants create and delete rights directly throughout (79 findings); moving all writes into microflows would be a redesign (SPB-169, 2026-11-05). |
| CONV002 | conv002_no_default_values.star.off | Titan Time house rule. Attribute defaults such as 0 and false are normal in Sales (38 findings) (SPB-169, 2026-11-05). |
| CONV003 | conv003_page_naming_suffix.star.off | Sales names pages its own way (_New, _Edit, _Home); renaming 26 pages gains nothing (SPB-169, 2026-11-05). |
| CONV009 | conv009_max_microflow_objects.star.off | Its 15-activity limit overlaps QUAL003 (25), which stays on (SPB-169, 2026-11-05). |
| CONV001 | conv001_boolean_naming.star.off | Titan Time house rule; renaming Boolean attributes means a data migration (14 findings) (SPB-169, 2026-11-05). |
| CONV004 | conv004_enumeration_prefix.star.off | Sales uses Enum_ throughout, and MPR001 objects to ENUM_ anyway (14 findings) (SPB-169, 2026-11-05). |
| CONV008 | conv008_module_role_mapping.star.off | Shared modules (FileUploader, FeedbackModule, DataConnect...) correctly map one module role to several user roles (9 findings) (SPB-169, 2026-11-05). |
| CONV005 | conv005_snippet_prefix.star.off | Sales uses SNIP_ for snippets; renaming gains nothing (5 findings) (SPB-169, 2026-11-05). |

## Accepted findings

| Rule | Element | Reason |
| --- | --- | --- |
| MPR008 | * | Overlapping activities on the microflow canvas only affect how diagrams look, not behavior. Built-in rule, can't be turned off (SPB-169, 2026-11-05). |
| MPR001 | SalesQuotation.Enum_* | Existing name; renaming entities and enumerations means a data migration. Built-in rule; new names are still checked (SPB-169, 2026-11-05). |
| MPR001 | SalesQuotation.Attachment_2 | Existing name; renaming entities and enumerations means a data migration. Built-in rule; new names are still checked (SPB-169, 2026-11-05). |
| MPR001 | SalesQuotation.RFQ_Helper | Existing name; renaming entities and enumerations means a data migration. Built-in rule; new names are still checked (SPB-169, 2026-11-05). |
| MPR003 | SalesQuotation.DomainModel | SalesQuotation has 19 persistent entities; splitting the module is a redesign. Built-in rule; other modules are still checked (SPB-169, 2026-11-05). |
| SEC003 | ProjectSecurity | Client decision, left with Josh (SPB-180, 2026-11-05): demo users are on at Production level. Recommended: turn them off before any production deploy (people sign in with real accounts). Stays accepted until he decides. |
| SEC004 | ProjectSecurity | Client decision, left with Josh (SPB-180, 2026-11-05): guest access serves the Login page and Homepage to visitors who aren't signed in. Recommended: keep it only if the sign-in page needs it. Separate real fix handed to Josh: the Anonymous user role also holds Administration.Administrator (create, edit and delete accounts and set their passwords); remove that module role from Anonymous in App Security (Studio Pro 11.12.2's connection can't edit project security). |
| SEC005 | ProjectSecurity | Client decision, left with Josh (SPB-180, 2026-11-05): strict mode is off. Recommended: turn it on after a test pass (it stops the browser running data requests the user's role doesn't allow, and can break client-side retrieves). Stays accepted until he decides. |
| CONV007 | Administrative.Administrative.ImpersonationRole | Right as it is (SPB-180, 2026-11-05): only the Administrator role can reach it, and an administrator manages every impersonation option. |
| SEC001 | Administrative.ImpersonationOverride | Right as it is (SPB-180, 2026-11-05): no role has access, so nothing reaches it from the browser; only microflows that run without entity access use it (the impersonation switch). |
| DESIGN001 | DataConnect.DataConnect.Customers | Mirrors a table in an outside system and has to match it field for field. Rule stays on for new entities. |
| DESIGN001 | DataConnect.DataConnect.Plants | Mirrors a table in an outside system and has to match it field for field. Rule stays on for new entities. |
| DESIGN001 | DataConnect.DataConnect.UnitOfMeasures | Mirrors a table in an outside system and has to match it field for field. Rule stays on for new entities. |
| SEC001 | OutlookIntegration.AuthRequest | Right as it is (SPB-180, 2026-11-05): holds Outlook sign-in state; no role has access on purpose, and only the sign-in microflows (no entity access) touch it. |
| SEC001 | OutlookIntegration.DownloadedFile | Right as it is (SPB-180, 2026-11-05): no role has access and nothing in the model uses it, so nothing is exposed. Deleting the unused entity is housekeeping for Josh, not a security fix. |
| SEC001 | OutlookIntegration.MicrosoftConnection | Right as it is (SPB-180, 2026-11-05): holds each user's encrypted Outlook tokens; no role has access on purpose, and only the connection microflows (no entity access) touch it. |
| CONV007 | OutlookIntegration.OutlookIntegration.OutlookConfiguration | Right as it is (SPB-180, 2026-11-05): one settings object, readable and writable only by the Outlook Administrator role. |
| QUAL003 | OutlookIntegration.OutlookIntegration.SUB_OutlookDrop_PrepareImport | Existing large but working flow. Rule stays on to catch new ones. |
| SEC001 | SalesQuotation.Attachment_2 | Right as it is (SPB-180, 2026-11-05): no role has access and nothing in the model uses it, so nothing is exposed. Deleting the unused entity is housekeeping for Josh, not a security fix. |
| QUAL001 | SalesQuotation.SalesQuotation.ACT_RFQHeader_SendChange | Existing RFQ send flow, complex but working. Rule stays on to catch new ones. |
| QUAL003 | SalesQuotation.SalesQuotation.ACT_RFQHeader_SendChange | Existing large but working flow. Rule stays on to catch new ones. |
| QUAL001 | SalesQuotation.SalesQuotation.ACT_RFQRequest_Send | Existing RFQ send flow, complex but working. Rule stays on to catch new ones. |
| QUAL003 | SalesQuotation.SalesQuotation.ACT_RFQRequest_Send | Existing large but working flow. Rule stays on to catch new ones. |
| CONV007 | SalesQuotation.SalesQuotation.Attachment | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| CUSTOM001 | SalesQuotation.SalesQuotation.Attachment_2 | Existing entity name; renaming means a data migration (same as MPR001). |
| CUSTOM002 | SalesQuotation.SalesQuotation.Attachment_NewEdit | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CUSTOM002 | SalesQuotation.SalesQuotation.BCo_CustomerMaster_UppercaseCountry | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CONV007 | SalesQuotation.SalesQuotation.BusinessPartner | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| CUSTOM002 | SalesQuotation.SalesQuotation.CalculateDashboardData | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| QUAL003 | SalesQuotation.SalesQuotation.CalculateDashboardData | Existing large but working flow. Rule stays on to catch new ones. |
| CONV007 | SalesQuotation.SalesQuotation.ContactMaster | Right as it is (SPB-180, 2026-11-05): master data from SAP shared by the whole sales team; only signed-in sales roles have access; Anonymous has none. |
| CONV015 | SalesQuotation.SalesQuotation.ContactMaster | Existing working validation rule on the entity. Rule stays on for new work. |
| SEC008 | SalesQuotation.SalesQuotation.ContactMaster | Right as it is (SPB-180, 2026-11-05): contacts at customer companies (from SAP); every sales role needs their e-mail addresses to send quotes. Business contact data, not consumers'. |
| CONV007 | SalesQuotation.SalesQuotation.CustomerDetail | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| CONV015 | SalesQuotation.SalesQuotation.CustomerMaster | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV007 | SalesQuotation.SalesQuotation.CustomerMaster | Right as it is (SPB-180, 2026-11-05): master data from SAP shared by the whole sales team; only signed-in sales roles have access; Anonymous has none. |
| CONV016 | SalesQuotation.SalesQuotation.CustomerMaster | Deliberate, small handler (upper-cases the country). Rule stays on for new handlers. |
| CUSTOM002 | SalesQuotation.SalesQuotation.DeleteAttachment | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| DESIGN001 | SalesQuotation.SalesQuotation.MyRequestsDashboard | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CUSTOM002 | SalesQuotation.SalesQuotation.OCe_QuoteHeaderSoldTo | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CUSTOM002 | SalesQuotation.SalesQuotation.OCh_RFQItems_QuoteLine | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CUSTOM002 | SalesQuotation.SalesQuotation.OCh_RFQRequest_Quote | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CONV007 | SalesQuotation.SalesQuotation.PricingCondition | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| CONV015 | SalesQuotation.SalesQuotation.PricingCondition | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV007 | SalesQuotation.SalesQuotation.PricingOption | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| DESIGN001 | SalesQuotation.SalesQuotation.PricingOption | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV017 | SalesQuotation.SalesQuotation.PricingOption | Calculated on purpose (pricing totals and lock state). Rule stays on so new ones are a deliberate choice. |
| CONV007 | SalesQuotation.SalesQuotation.PricingOptionHelper | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| CONV007 | SalesQuotation.SalesQuotation.Products | Right as it is (SPB-180, 2026-11-05): master data from SAP shared by the whole sales team; only signed-in sales roles have access; Anonymous has none. |
| CONV007 | SalesQuotation.SalesQuotation.Quote | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows; the planned Purchasing role also reads quotes and works RFQs, because quote lines are sent to it as RFQs (JJ4784-71). Revisit when Purchasing's stories are written. Only signed-in sales roles have access; Anonymous has none. |
| CONV007 | SalesQuotation.SalesQuotation.QuoteDetail | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows; the planned Purchasing role also reads quotes and works RFQs, because quote lines are sent to it as RFQs (JJ4784-71). Revisit when Purchasing's stories are written. Only signed-in sales roles have access; Anonymous has none. |
| CONV017 | SalesQuotation.SalesQuotation.QuoteDetail | Calculated on purpose (pricing totals and lock state). Rule stays on so new ones are a deliberate choice. |
| DESIGN001 | SalesQuotation.SalesQuotation.QuoteDetail | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV015 | SalesQuotation.SalesQuotation.QuoteDetail | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV015 | SalesQuotation.SalesQuotation.QuoteHeader | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV007 | SalesQuotation.SalesQuotation.QuoteHeader | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows; the planned Purchasing role also reads quotes and works RFQs, because quote lines are sent to it as RFQs (JJ4784-71). Revisit when Purchasing's stories are written. Only signed-in sales roles have access; Anonymous has none. |
| CONV017 | SalesQuotation.SalesQuotation.QuoteHeader | Calculated on purpose (pricing totals and lock state). Rule stays on so new ones are a deliberate choice. |
| DESIGN001 | SalesQuotation.SalesQuotation.QuoteHeader | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV007 | SalesQuotation.SalesQuotation.RFQHeader | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows; the planned Purchasing role also reads quotes and works RFQs, because quote lines are sent to it as RFQs (JJ4784-71). Revisit when Purchasing's stories are written. Only signed-in sales roles have access; Anonymous has none. |
| DESIGN001 | SalesQuotation.SalesQuotation.RFQItems | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV007 | SalesQuotation.SalesQuotation.RFQItems | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows; the planned Purchasing role also reads quotes and works RFQs, because quote lines are sent to it as RFQs (JJ4784-71). Revisit when Purchasing's stories are written. Only signed-in sales roles have access; Anonymous has none. |
| CONV007 | SalesQuotation.SalesQuotation.RFQ_Helper | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows; the planned Purchasing role also reads quotes and works RFQs, because quote lines are sent to it as RFQs (JJ4784-71). Revisit when Purchasing's stories are written. Only signed-in sales roles have access; Anonymous has none. |
| CUSTOM001 | SalesQuotation.SalesQuotation.RFQ_Helper | Existing entity name; renaming means a data migration (same as MPR001). |
| CONV007 | SalesQuotation.SalesQuotation.ScenarioDescription | Right as it is (SPB-180, 2026-11-05): the sales team works every quote and RFQ together (the worklists show all owners and filter by owner, JJ4784-55), so Sales Associate, Manager and Administrator see all rows. Only signed-in sales roles have access; Anonymous has none. |
| CONV007 | SalesQuotation.SalesQuotation.VendorMaster | Right as it is (SPB-180, 2026-11-05): master data from SAP shared by the whole sales team and the planned Purchasing role (which also maintains vendors); only signed-in sales roles have access; Anonymous has none. |
| SEC008 | SalesQuotation.SalesQuotation.VendorMaster | Right as it is (SPB-180, 2026-11-05): vendor company contacts; the sales roles and the planned Purchasing role need the e-mail addresses to send RFQs. Business contact data, not consumers'. |
| CONV013 | OutlookIntegration.ACT_OutlookConfiguration_Save | Every Java and REST call here has a custom error handler that logs the error and shows the user a clear message or returns a failure the caller handles (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.ACT_OutlookConfiguration_TestSettings | Every Java and REST call here has a custom error handler that logs the error and shows the user a clear message or returns a failure the caller handles (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.SUB_Graph_DownloadAttachment | Every Java and REST call here has a custom error handler that logs the error and shows the user a clear message or returns a failure the caller handles (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.SUB_Graph_Get | Its REST call already has a custom handler (without rollback) that returns Microsoft's response, which every caller checks (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.SUB_Graph_Post | Its REST call already has a custom handler (without rollback) that returns Microsoft's response, which every caller checks (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.SUB_MicrosoftConnection_CreateAuthorizationUrl | Default is right (SPB-181, 2026-11-05): its only Java call, CommunityCommons.RandomString, runs in memory and reaches no outside system; a failure would be a bug, and rolling back with an error is the right outcome. |
| CONV013 | OutlookIntegration.SUB_MicrosoftConnection_GetAccessToken | Every Java and REST call here has a custom error handler that logs the error and shows the user a clear message or returns a failure the caller handles (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.SUB_MicrosoftConnection_RequestToken | Every Java and REST call here has a custom error handler that logs the error and shows the user a clear message or returns a failure the caller handles (SPB-181, 2026-11-05). |
| CONV013 | OutlookIntegration.SUB_MicrosoftConnection_Store | Default is right (SPB-181, 2026-11-05): its two Java calls encrypt the new tokens with the app's encryption key; they fail only when that key itself is broken, which the settings page's save already reports, and rolling back means no half-stored connection is saved. |
| CONV013 | OutlookIntegration.SUB_OutlookConfiguration_GetOrCreate | Default is right (SPB-181, 2026-11-05): its only Java call, CommunityCommons.GetApplicationUrl, reads the app's own setting and can't fail on outside conditions. |
| CONV013 | SalesQuotation.SUB_CopyPricingOption | Default is right (SPB-181, 2026-11-05): CommunityCommons.Clone copies the quote's own objects in memory (no outside system); a failure is a bug, and rolling back undoes the whole copy instead of leaving a half-copied quote. |
| CONV013 | SalesQuotation.SUB_CopyPricingOptionList | Default is right (SPB-181, 2026-11-05): CommunityCommons.Clone copies the quote's own objects in memory (no outside system); a failure is a bug, and rolling back undoes the whole copy instead of leaving a half-copied quote. |
| CONV013 | SalesQuotation.SUB_CopyQuote_NewVersion | Default is right (SPB-181, 2026-11-05): CommunityCommons.Clone copies the quote's own objects in memory (no outside system); a failure is a bug, and rolling back undoes the whole copy instead of leaving a half-copied quote. |
| CONV013 | SalesQuotation.SUB_QuoteHasUnsavedChanges | Default is right (SPB-181, 2026-11-05): objectIsNew and objectHasChangedMemberValue are read-only checks in memory; they reach no outside system. |
| CONV013 | SalesQuotation.SUB_QuoteItemDuplicate | Default is right (SPB-181, 2026-11-05): CommunityCommons.Clone copies the quote's own objects in memory (no outside system); a failure is a bug, and rolling back undoes the whole copy instead of leaving a half-copied quote. |

CONV013 rows: decided call by call on SPB-181 (2026-11-05). mxcli's CONV013 reports every REST and Java call on this 11.12.2 model as default handling, even ones set to Custom (tested on SPB-181), so those rows record a check made by hand. Security rows (CONV007, SEC001, SEC003-005, SEC008): decided on SPB-180 (2026-11-05); SEC003, SEC004 and SEC005 are client decisions waiting on Josh. Rules decided by Josh on SPB-169 (2026-11-05), one per rule.
