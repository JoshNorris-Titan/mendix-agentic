(update Microflows$Microflow MyFirstModule.ZZ_MfSmall
  (set (id "e8f2") :range (CustomRange :limitExpression "5" :offsetExpression "0"))
  (insert (into (id "c7ba") items) (SortItem :attributeRef (DomainModels$AttributeRef :attribute "MyFirstModule.ZZ_Item.Qty") :sortOrder "Descending")))
(check-errors :type Microflows$Microflow :document MyFirstModule.ZZ_MfSmall)
