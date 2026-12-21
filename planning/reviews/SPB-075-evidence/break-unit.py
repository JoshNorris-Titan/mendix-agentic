import sqlite3, uuid, sys, os
mpr, uid, root = sys.argv[1], sys.argv[2], sys.argv[3]
u = uuid.UUID(uid)
c = sqlite3.connect(mpr)
for b in (u.bytes_le, u.bytes):
    n = c.execute("delete from Unit where UnitID=?", (b,)).rowcount
    print("deleted rows", n)
c.commit()
p = os.path.join(root, "mprcontents", uid[0:2], uid[2:4], uid + ".mxunit")
os.remove(p); print("removed", p)
