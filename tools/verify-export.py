import zipfile, struct, csv, io, json
from pathlib import Path
p=max((Path(__file__).resolve().parents[1]/'exports').glob('*.zip'),key=lambda p:p.stat().st_mtime)
with zipfile.ZipFile(p) as z:
    assert z.testzip() is None
    project=json.loads(z.read('projet.json'))
    clouds={}
    for name in z.namelist():
        if not name.endswith('_mesh.ply'): continue
        data=z.read(name); end=data.index(b'end_header\n')+11
        header=data[:end].decode(); n=int(header.split('element vertex ')[1].splitlines()[0]); nf=int(header.split('element face ')[1].splitlines()[0])
        assert len(data)==end+n*16+nf*13
        ident=int(name.split('_')[1]); points=[struct.unpack_from('<fff',data,end+i*16) for i in range(n)]; clouds[ident]=points
        pc=z.read(name.replace('_mesh','_points')); off=pc.index(b'end_header\n')+11
        assert pc[off:]==data[end:end+n*16]
        for i in range(nf):
            count,a,b,c=struct.unpack_from('<BIII',data,end+n*16+i*13)
            assert count==3 and max(a,b,c)<n
        obj=z.read(f'fragment_{ident}.obj').decode().splitlines(); verts=[line for line in obj if line.startswith('v ')]; assert len(verts)==n
        assert all(tuple(map(float,line.split()[1:4]))==points[i] for i,line in enumerate(verts))
    rows=list(csv.DictReader(io.StringIO(z.read('correspondances.csv').decode())))
    for row in rows:
        a=clouds[int(row['fragment_a'])][int(row['point_index_a'])]; b=clouds[int(row['fragment_b'])][int(row['point_index_b'])]
        assert all(abs(a[i]-float(row[f'{axis}_a_mm']))<1e-6 for i,axis in enumerate('xyz'))
        dist=sum((x-y)**2 for x,y in zip(a,b))**.5
        assert abs(dist-float(row['distance_mm']))<1e-5
    print(f'Archive verified: {len(clouds)} fragments, {len(rows)} valid pairs; PLY point/mesh and OBJ indices agree. Erosion={project["config"]["erosion"]} mm')
