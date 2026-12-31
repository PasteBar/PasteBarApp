# A fake xdg-desktop-portal with RemoteDesktop. MODE: ok | dialog (the question stays open DELAY s) |
# slow (a known permission, answered after DELAY s) | nokeyboard (allowed, but without the keyboard) | cancel | hangregister (never answers Register) | endsession
import os, sys, time, dbus, dbus.service, dbus.mainloop.glib
from gi.repository import GLib
MODE=os.environ.get('MODE','ok'); DELAY=float(os.environ.get('DELAY','6')); T0=time.time()
def log(*a): print('%5.1f portal:'%(time.time()-T0),*a,flush=True)
dbus.mainloop.glib.DBusGMainLoop(set_as_default=True); bus=dbus.SessionBus()
RD='org.freedesktop.portal.RemoteDesktop'; P='/org/freedesktop/portal/desktop'; sessions={}; tokens=[0]; valid={'old'} if MODE=='slow' else set()
class Request(dbus.service.Object):
  @dbus.service.signal('org.freedesktop.portal.Request',signature='ua{sv}')
  def Response(self,code,results): pass
class Session(dbus.service.Object):
  @dbus.service.method('org.freedesktop.portal.Session')
  def Close(self): log('session CLOSED'); sessions.pop(self.p,None); self.remove_from_connection()
def req(sender,opts,code,results,delay=0.05):
  p=P+'/request/'+sender[1:].replace('.','_')+'/'+str(opts['handle_token']); r=Request(bus,p)
  def go(): r.Response(dbus.UInt32(code),dbus.Dictionary(results,signature='sv')); r.remove_from_connection(); return False
  GLib.timeout_add(int(delay*1000),go); return dbus.ObjectPath(p)
class Portal(dbus.service.Object):
  @dbus.service.method('org.freedesktop.host.portal.Registry',in_signature='sa{sv}',async_callbacks=('ok','err'))
  def Register(self,app,o,ok,err):
    log('Register',app)
    if MODE!='hangregister': ok()
  @dbus.service.method('org.freedesktop.DBus.Properties',in_signature='ss',out_signature='v')
  def Get(self,i,n): return dbus.UInt32({'version':2,'AvailableDeviceTypes':7}[n]) if i==RD else dbus.UInt32(1)
  @dbus.service.method('org.freedesktop.DBus.Properties',in_signature='s',out_signature='a{sv}')
  def GetAll(self,i): return dbus.Dictionary({'version':dbus.UInt32(2),'AvailableDeviceTypes':dbus.UInt32(7)} if i==RD else {'version':dbus.UInt32(1)},signature='sv')
  @dbus.service.method(RD,in_signature='a{sv}',out_signature='o',sender_keyword='s')
  def CreateSession(self,o,s):
    p=P+'/session/'+s[1:].replace('.','_')+'/'+str(o['session_handle_token']); x=Session(bus,p); x.p=p; sessions[p]={'tok':None}
    return req(s,o,0,{'session_handle':p})
  @dbus.service.method(RD,in_signature='oa{sv}',out_signature='o',sender_keyword='s')
  def SelectDevices(self,p,o,s):
    sessions[p]['tok']=str(o.get('restore_token','')); log('SelectDevices types=%s persist=%s token=%r'%(o.get('types'),o.get('persist_mode'),sessions[p]['tok'])); return req(s,o,0,{})
  @dbus.service.method(RD,in_signature='osa{sv}',out_signature='o',sender_keyword='s')
  def Start(self,p,parent,o,s):
    known=sessions[p]['tok'] in valid and MODE!='dialog'; d=(DELAY if MODE=='slow' else 0.05) if known else DELAY
    log('Start:','known token, no question' if known else 'QUESTION on the screen for %ss'%DELAY)
    valid.discard(sessions[p]['tok'])
    if MODE=='cancel': return req(s,o,1,{},d)
    tokens[0]+=1; t='token%d'%tokens[0]; valid.add(t)
    return req(s,o,0,{'devices':dbus.UInt32(0 if MODE=='nokeyboard' else 1),'restore_token':t},d)
  def key(self,p,kind,k,st):
    if p not in sessions: raise dbus.DBusException('no session')
    log('KEY %s %s %s'%(kind,{0xffe3:'Ctrl',0x76:'v',0xff09:'Tab',0xff0d:'Enter',29:'Ctrl',47:'v'}.get(int(k),k),'down' if st else 'up'))
  @dbus.service.method(RD,in_signature='oa{sv}iu')
  def NotifyKeyboardKeysym(self,p,o,k,st): self.key(p,'sym',k,st)
  @dbus.service.method(RD,in_signature='oa{sv}iu')
  def NotifyKeyboardKeycode(self,p,o,k,st): self.key(p,'code',k,st)
n=dbus.service.BusName('org.freedesktop.portal.Desktop',bus); Portal(bus,P); GLib.MainLoop().run()
