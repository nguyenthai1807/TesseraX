import sys,os,json,glob
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H)
from validator import validate_file
D=os.path.join(os.environ.get('DATA_DIR','dataset/dataset-FinalHackathon-main'),''); seed,th=sys.argv[1],sys.argv[2]; T=[0,0,0]
for n in ['54304','232161','PPJ-QJM-002-100CT','V3207-BLUE','228','9968']:
    o=[]
    for m in ('plus','control'):
        f=f'{H}/{os.environ.get("TAG","") if m=="control" else ""}plus_{n}_{seed}_{th}_{m}.result.json'
        if not os.path.exists(f): o.append(None); continue
        e,s=validate_file(D+n+'.json',f); r=json.load(open(f)); o.append((s['util'],s['fabric_m'],len(e),[(p['spreads'][0],s['markers'][p['marker_id']]['sets'],round(s['markers'][p['marker_id']]['util'],2)) for p in r['markers']],s['ideal_m']))
    if None in o: print(n,o); continue
    T[0]+=o[0][1];T[1]+=o[1][1];T[2]+=o[0][4]
    print(f"{n:18s} plus {o[0][0]:.2f}  control {o[1][0]:.2f}  diff {o[0][0]-o[1][0]:+.2f}  fabric {o[0][1]:.2f} vs {o[1][1]:.2f}  errors {o[0][2]},{o[1][2]}\n     plus (plies,sets,util) {o[0][3]}\n     ctrl {o[1][3]}")
print(f"total plus {T[2]/T[0]*100:.2f} control {T[2]/T[1]*100:.2f}")
