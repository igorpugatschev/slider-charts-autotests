"""Read-only OOXML oracle для сохранённой Mac Excel модели."""
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET
from zipfile import ZipFile


def inspect_xlsx(path: Path) -> dict:
    shapes=[]
    with ZipFile(path) as archive:
        if archive.testzip() is not None:raise ValueError('CORRUPT_XLSX')
        for name in archive.namelist():
            if not (name.startswith('xl/drawings/drawing') and name.endswith('.xml')):continue
            for anchor in ET.fromstring(archive.read(name)):
                for element in anchor.iter():
                    if not element.tag.endswith('}cNvPr'):continue
                    title=element.get('title','');model=None
                    if title.startswith('{'):
                        try:model=json.loads(title)
                        except json.JSONDecodeError:pass
                    shapes.append({'name':element.get('name'),'model_id':model.get('id') if model else None,
                        'model':model,'metadata_present':bool(model and element.get('descr')),
                        'title_bytes':len(title.encode()),'description_bytes':len(element.get('descr','').encode()),
                        'geometry':[dict(e.attrib) for e in anchor.iter() if e.tag.endswith('}ext') and 'cx' in e.attrib]})
    return {'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'bytes':path.stat().st_size,'shapes':shapes}


def require_first_column(receipt, expected):
    shapes=receipt['shapes']
    if len(shapes)!=1 or not shapes[0]['metadata_present']:raise AssertionError('SLIDER_METADATA_MISSING')
    model=shapes[0]['model']
    actual=[d['values'][0] for d in model['datasets']]
    if actual!=expected:raise AssertionError(f'COLUMN_MISMATCH:{actual}')
    return {'model_id':model['id'],'first_column':actual,'total':sum(actual),'shape_name':shapes[0]['name']}
