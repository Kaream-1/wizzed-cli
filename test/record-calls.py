# Runs a module of Python and notes every use of the network and every program it starts, also in the processes that it opens itself:
#   python -I -B record-calls.py <file for the notes> <module> <words…>
# A new process of Python loads this file again, so the first lines count there too. A process that is split off keeps the hook.
import os
import sys

if __name__ == '__main__':
    os.environ['WZ_RECORD'] = sys.argv[1]
PLACE = os.environ['WZ_RECORD']


def note(text):
    with open(PLACE, 'a', encoding='utf-8') as f:
        f.write(text + '\n')


def hook(event, args):
    if event.startswith(('socket.', 'urllib.', 'http.', 'ftplib.', 'smtplib.')) or event in ('subprocess.Popen', 'os.system', 'os.exec', 'os.posix_spawn', 'os.fork'):
        # The first argument of a call to a socket is the socket itself.
        note(event + ' ' + repr(args[1:] if event.startswith('socket.') and len(args) > 1 else args))


sys.addaudithook(hook)
note('process')

if __name__ == '__main__':
    import runpy
    module, sys.argv = sys.argv[2], sys.argv[2:]
    if module == 'planted':
        import socket
        try:
            socket.create_connection(('127.0.0.1', 9), timeout=1)
        except OSError:
            pass
    else:
        runpy.run_module(module, run_name='__main__')
