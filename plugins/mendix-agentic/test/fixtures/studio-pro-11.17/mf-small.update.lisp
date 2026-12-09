(update Microflows$Microflow MyFirstModule.ZZ_MfSmall
  (set (id "6ed7") :action (RetrieveAction "Items" :byDatabaseQuery ("MyFirstModule.ZZ_Item" "[Qty > 0]" false)))
  (set (id "2af2") :action (LogMessageAction :node "'ZZ'" :messageTemplate (StringTemplate ("'a'" "$Item/Name") "{1} of {2}")))
  (set (id "a7d6") :splitCondition (ExpressionSplitCondition "$Item/Qty > 1"))
  (set (id "c1fa") :returnValue "true")
  (set (id "b83f") :returnValue "false")
  (set (id "64df") :documentation "Small \"one\"")
  (insert (into (id "64df") allowedModuleRoles) "MyFirstModule.User"))
