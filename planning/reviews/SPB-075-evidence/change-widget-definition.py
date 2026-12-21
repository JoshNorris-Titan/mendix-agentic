import zipfile, sys, shutil
src = sys.argv[1]; tmp = src + ".tmp"
zin = zipfile.ZipFile(src); zout = zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED)
for i in zin.infolist():
    d = zin.read(i.filename)
    if i.filename == "Badge.xml":
        s = d.decode()
        s = s.replace('<property key="value" type="textTemplate"', '<property key="spb075Extra" type="boolean" defaultValue="false"><caption>SPB075 extra</caption><description /></property>\n                <property key="value" type="textTemplate"', 1)
        d = s.encode()
    zout.writestr(i, d)
zout.close(); zin.close(); shutil.move(tmp, src); print("patched", src)
