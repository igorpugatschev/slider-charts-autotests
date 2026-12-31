"""Сборка двух native слайдов: сохраняет binary OLE, remaps внутренние relationships."""
import argparse, posixpath, zipfile, xml.etree.ElementTree as E
R='http://schemas.openxmlformats.org/package/2006/relationships'
P='http://schemas.openxmlformats.org/presentationml/2006/main'
O='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
C='http://schemas.openxmlformats.org/package/2006/content-types'
def xml_bytes(root):
 E.register_namespace('p',P)
 E.register_namespace('r',O)
 E.register_namespace('a','http://schemas.openxmlformats.org/drawingml/2006/main')
 namespace=root.tag.split('}')[0].lstrip('{')
 if namespace in (R,C): E.register_namespace('',namespace)
 return E.tostring(root,encoding='utf-8',xml_declaration=True)

def read_checked(file):
 with zipfile.ZipFile(file) as z:
  names=z.namelist()
  if len(names)!=len(set(names)): raise ValueError('Duplicate OPC part name')
  parts={n:z.read(n) for n in names}
 for name,data in parts.items():
  if not name.endswith('.rels'): continue
  owner=posixpath.join(posixpath.dirname(posixpath.dirname(name)),posixpath.basename(name)[:-5])
  if name=='_rels/.rels': owner=''
  rels=E.fromstring(data);ids=[r.get('Id') for r in rels]
  if len(ids)!=len(set(ids)):raise ValueError('Duplicate relationship Id: '+name)
  for rel in rels:
   if rel.get('TargetMode')=='External':continue
   target=rel.get('Target')
   if not target:raise ValueError('Missing relationship target: '+name)
   dest=posixpath.normpath(posixpath.join(posixpath.dirname(owner),target)).lstrip('/')
   if dest not in parts:raise ValueError('Dangling OPC relationship: '+name+' -> '+dest)
 pres=E.fromstring(parts['ppt/presentation.xml']);ids=pres.find('{'+P+'}sldIdLst')
 if ids is None or len(ids)!=1:raise ValueError('Producer requires one-slide source')
 return parts

def build(first,second,output):
 result=read_checked(first)
 source=read_checked(second)
 def relpart(part): return posixpath.join(posixpath.dirname(part),'_rels',posixpath.basename(part)+'.rels')
 todo=['ppt/slides/slide1.xml']; parts=set()
 while todo:
  part=todo.pop()
  if part in parts: continue
  parts.add(part); rp=relpart(part)
  if rp not in source: continue
  parts.add(rp)
  for rel in E.fromstring(source[rp]):
   if rel.get('TargetMode')!='External': todo.append(posixpath.normpath(posixpath.join(posixpath.dirname(part),rel.get('Target'))).lstrip('/'))
 mapping={n:posixpath.join(posixpath.dirname(n),'qa2_'+posixpath.basename(n)) for n in parts if '/_rels/' not in n}
 mapping["ppt/slides/slide1.xml"]="ppt/slides/slide2.xml"
 for part in list(mapping):
  rp=relpart(part)
  if rp in parts: mapping[rp]=relpart(mapping[part])
 for part in parts:
  data=source[part]
  if '/_rels/' in part:
   root=E.fromstring(data); owner=posixpath.join(posixpath.dirname(posixpath.dirname(part)),posixpath.basename(part)[:-5])
   for rel in root:
    if rel.get('TargetMode')=='External':continue
    old=posixpath.normpath(posixpath.join(posixpath.dirname(owner),rel.get('Target'))).lstrip('/')
    rel.set('Target',posixpath.relpath(mapping[old],posixpath.dirname(mapping[owner])))
   data=xml_bytes(root)
  if mapping[part] in result:raise ValueError("Imported OPC part collision: "+mapping[part])
  result[mapping[part]]=data
 types=E.fromstring(result['[Content_Types].xml'])
 for entry in E.fromstring(source['[Content_Types].xml']):
  name=entry.get('PartName','').lstrip('/')
  if name in mapping: types.append(E.Element('{'+C+'}Override',PartName='/'+mapping[name],ContentType=entry.get('ContentType')))
 result['[Content_Types].xml']=xml_bytes(types)
 rels=E.fromstring(result['ppt/_rels/presentation.xml.rels']); rid='rIdQaSecond'
 if any(r.get("Id")==rid for r in rels):raise ValueError("Imported relationship Id collision")
 rels.append(E.Element('{'+R+'}Relationship',Id=rid,Type=O+'/slide',Target=posixpath.relpath(mapping['ppt/slides/slide1.xml'],'ppt')))
 result['ppt/_rels/presentation.xml.rels']=xml_bytes(rels)
 pres=E.fromstring(result['ppt/presentation.xml']); ids=pres.find('{'+P+'}sldIdLst'); ids.append(E.Element('{'+P+'}sldId',{'id':str(max(int(n.get('id')) for n in ids)+1),'{'+O+'}id':rid}))
 result['ppt/presentation.xml']=xml_bytes(pres)
 with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as z:
  for name,data in result.items():z.writestr(name,data)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('first');p.add_argument('second');p.add_argument('output');a=p.parse_args();build(a.first,a.second,a.output)
