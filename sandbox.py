"""Only the WebAssembly guest runs user input. No host directories or functions are provided."""
import sys, json, pathlib, base64, re
here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here / 'runtime'))
from wasi_python import run, Mount, Stat

class MemoryFiles:
    """A bounded flat guest directory. No string supplied by the guest is a host path."""
    def __init__(self):
        self.files = {}

    def stat(self, path):
        if path == '/':
            return Stat('dir')
        return Stat('file', len(self.read(path)))

    def list(self, path):
        if path != '/':
            raise NotADirectoryError
        return [(k[1:], 'file') for k in self.files]

    def read(self, path):
        if path not in self.files:
            raise FileNotFoundError
        return self.files[path]

    def write(self, path, data):
        if '/' in path[1:] or len(self.files) >= 20 or sum(map(len,self.files.values()))+len(data)>2000000:
            raise PermissionError
        self.files[path]=data

    def remove(self, path):
        self.read(path)
        self.files.pop(path)

    def mkdir(self, path):
        raise PermissionError

    def rmdir(self, path):
        raise PermissionError

    def rename(self, src, dest):
        self.write(dest, self.read(src))
        self.remove(src)

code = json.loads(sys.stdin.buffer.read())["code"]
assert isinstance(code, str) and len(code) <= 16000
out=MemoryFiles()
result = run(['-c', code], root=False, grants=(), env={'MPLCONFIGDIR':'/cache','MPLBACKEND':'Agg'},
             mounts=[Mount(out,'/out',writable=True),Mount(MemoryFiles(),'/cache',writable=True)],
             memory_bytes=384*1024**2,
             deadline_s=8, output_bytes=24000, max_open_files=50, max_file_calls=4000,
             cache_dir=here / 'data' / 'wasm-cache')
files=[dict(name=k[1:],data=base64.b64encode(v).decode('ascii')) for k,v in out.files.items()
       if v and re.fullmatch(r'/[\w -]{1,64}\.(png|csv|txt|json|md)',k,re.I)]
print(json.dumps(dict(ok=result.exit_code == 0 and not result.trapped, files=files,
                      output=result.stdout.decode('utf8','replace'),
                      error=result.stderr.decode('utf8','replace')[-3000:],
                      stopped=bool(result.trapped),truncated=bool(result.truncated))))
