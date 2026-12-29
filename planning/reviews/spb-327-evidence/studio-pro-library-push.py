# pushes with Studio Pro 11.17.0's own git library (libgit2), as Studio Pro would to a local folder
import ctypes as C, sys, os
L=C.CDLL(r"C:\Program Files\Mendix\11.17.0\modeler\runtimes\win-x64\native\git2-e632535.dll")
class SA(C.Structure): _fields_=[("s",C.POINTER(C.c_char_p)),("n",C.c_size_t)]
class E(C.Structure): _fields_=[("m",C.c_char_p),("k",C.c_int)]
L.git_error_last.restype=C.POINTER(E)
L.git_libgit2_init(); r=C.c_void_p(); m=C.c_void_p()
assert L.git_repository_open(C.byref(r),sys.argv[1].encode())==0; assert L.git_remote_lookup(C.byref(m),r,b"origin")==0
ref=sys.argv[2].encode(); a=(C.c_char_p*1)(ref+b":"+ref); rc=L.git_remote_push(m,C.byref(SA(a,1)),None)
print("libgit2 push", rc, "" if rc==0 else L.git_error_last().contents.m.decode())
