(create Microflows$Microflow MyFirstModule "ZZ_1117"
 (let (
 (o0 (StartEvent))
 (o2 (ActionActivity))
 (o3 (ActionActivity))
 (o4 (ExclusiveSplit :caption "Big?"))
 (o5 (EndEvent))
 (o6 (EndEvent))
 )
  (Microflow "ZZ_MfSmall"
   :parameters ((MicroflowParameterObject "Item" "Object" :entity "MyFirstModule.ZZ_Item"))
   :objects (o0 o2 o3 o4 o5 o6)
   :flows (
 (SequenceFlow (id o0) (id o2))
 (SequenceFlow (id o2) (id o3))
 (SequenceFlow (id o3) (id o4))
 (SequenceFlow (id o4) (id o5) :caseValue (:enumerationCase "true"))
 (SequenceFlow (id o4) (id o6) :caseValue (:enumerationCase "false"))
   ) :returnType "Boolean")))
