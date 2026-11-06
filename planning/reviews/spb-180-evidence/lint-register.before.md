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
| SEC003 | ProjectSecurity | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| SEC004 | ProjectSecurity | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| SEC005 | ProjectSecurity | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | Administrative.Administrative.ImpersonationRole | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| SEC001 | Administrative.ImpersonationOverride | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| DESIGN001 | DataConnect.DataConnect.Customers | Mirrors a table in an outside system and has to match it field for field. Rule stays on for new entities. |
| DESIGN001 | DataConnect.DataConnect.Plants | Mirrors a table in an outside system and has to match it field for field. Rule stays on for new entities. |
| DESIGN001 | DataConnect.DataConnect.UnitOfMeasures | Mirrors a table in an outside system and has to match it field for field. Rule stays on for new entities. |
| SEC001 | OutlookIntegration.AuthRequest | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| SEC001 | OutlookIntegration.DownloadedFile | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| SEC001 | OutlookIntegration.MicrosoftConnection | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | OutlookIntegration.OutlookIntegration.OutlookConfiguration | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| QUAL003 | OutlookIntegration.OutlookIntegration.SUB_OutlookDrop_PrepareImport | Existing large but working flow. Rule stays on to catch new ones. |
| SEC001 | SalesQuotation.Attachment_2 | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| QUAL001 | SalesQuotation.SalesQuotation.ACT_RFQHeader_SendChange | Existing RFQ send flow, complex but working. Rule stays on to catch new ones. |
| QUAL003 | SalesQuotation.SalesQuotation.ACT_RFQHeader_SendChange | Existing large but working flow. Rule stays on to catch new ones. |
| QUAL001 | SalesQuotation.SalesQuotation.ACT_RFQRequest_Send | Existing RFQ send flow, complex but working. Rule stays on to catch new ones. |
| QUAL003 | SalesQuotation.SalesQuotation.ACT_RFQRequest_Send | Existing large but working flow. Rule stays on to catch new ones. |
| CONV007 | SalesQuotation.SalesQuotation.Attachment | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CUSTOM001 | SalesQuotation.SalesQuotation.Attachment_2 | Existing entity name; renaming means a data migration (same as MPR001). |
| CUSTOM002 | SalesQuotation.SalesQuotation.Attachment_NewEdit | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CUSTOM002 | SalesQuotation.SalesQuotation.BCo_CustomerMaster_UppercaseCountry | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CONV007 | SalesQuotation.SalesQuotation.BusinessPartner | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CUSTOM002 | SalesQuotation.SalesQuotation.CalculateDashboardData | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| QUAL003 | SalesQuotation.SalesQuotation.CalculateDashboardData | Existing large but working flow. Rule stays on to catch new ones. |
| CONV007 | SalesQuotation.SalesQuotation.ContactMaster | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV015 | SalesQuotation.SalesQuotation.ContactMaster | Existing working validation rule on the entity. Rule stays on for new work. |
| SEC008 | SalesQuotation.SalesQuotation.ContactMaster | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | SalesQuotation.SalesQuotation.CustomerDetail | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV015 | SalesQuotation.SalesQuotation.CustomerMaster | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV007 | SalesQuotation.SalesQuotation.CustomerMaster | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV016 | SalesQuotation.SalesQuotation.CustomerMaster | Deliberate, small handler (upper-cases the country). Rule stays on for new handlers. |
| CUSTOM002 | SalesQuotation.SalesQuotation.DeleteAttachment | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| DESIGN001 | SalesQuotation.SalesQuotation.MyRequestsDashboard | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CUSTOM002 | SalesQuotation.SalesQuotation.OCe_QuoteHeaderSoldTo | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CUSTOM002 | SalesQuotation.SalesQuotation.OCh_RFQItems_QuoteLine | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CUSTOM002 | SalesQuotation.SalesQuotation.OCh_RFQRequest_Quote | Existing microflow from before the prefix convention; renaming it is not worth the churn. Rule stays on for new microflows. |
| CONV007 | SalesQuotation.SalesQuotation.PricingCondition | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV015 | SalesQuotation.SalesQuotation.PricingCondition | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV007 | SalesQuotation.SalesQuotation.PricingOption | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| DESIGN001 | SalesQuotation.SalesQuotation.PricingOption | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV017 | SalesQuotation.SalesQuotation.PricingOption | Calculated on purpose (pricing totals and lock state). Rule stays on so new ones are a deliberate choice. |
| CONV007 | SalesQuotation.SalesQuotation.PricingOptionHelper | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | SalesQuotation.SalesQuotation.Products | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | SalesQuotation.SalesQuotation.Quote | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | SalesQuotation.SalesQuotation.QuoteDetail | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV017 | SalesQuotation.SalesQuotation.QuoteDetail | Calculated on purpose (pricing totals and lock state). Rule stays on so new ones are a deliberate choice. |
| DESIGN001 | SalesQuotation.SalesQuotation.QuoteDetail | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV015 | SalesQuotation.SalesQuotation.QuoteDetail | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV015 | SalesQuotation.SalesQuotation.QuoteHeader | Existing working validation rule on the entity. Rule stays on for new work. |
| CONV007 | SalesQuotation.SalesQuotation.QuoteHeader | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV017 | SalesQuotation.SalesQuotation.QuoteHeader | Calculated on purpose (pricing totals and lock state). Rule stays on so new ones are a deliberate choice. |
| DESIGN001 | SalesQuotation.SalesQuotation.QuoteHeader | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV007 | SalesQuotation.SalesQuotation.RFQHeader | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| DESIGN001 | SalesQuotation.SalesQuotation.RFQItems | Existing working entity in the quotation model; splitting it means a data migration for no behavior gain. Rule stays on for new entities. |
| CONV007 | SalesQuotation.SalesQuotation.RFQItems | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | SalesQuotation.SalesQuotation.RFQ_Helper | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CUSTOM001 | SalesQuotation.SalesQuotation.RFQ_Helper | Existing entity name; renaming means a data migration (same as MPR001). |
| CONV007 | SalesQuotation.SalesQuotation.ScenarioDescription | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| CONV007 | SalesQuotation.SalesQuotation.VendorMaster | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |
| SEC008 | SalesQuotation.SalesQuotation.VendorMaster | Accepted for now; whether it is right is decided on SPB-180 (WebCoQuote security review). |

Not accepted on purpose: CONV013's 26 findings (outside calls and Java actions with default error handling) are fixed on SPB-181, so WebCoQuote's lint reports them until then. Decisions made by Josh on SPB-169 (2026-11-05), one per rule.
