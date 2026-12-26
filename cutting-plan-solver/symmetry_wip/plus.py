"""python plus.py DATASET SEED TA TB THREADS plus|control
plus: base solver TA seconds, then TB seconds of improvement that starts from its layouts and is accepted only if fabric drops.
control: base solver alone for TA+TB seconds."""
import os,sys,json,time
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H)
import api,cop
from validator import validate_file
from ortools.sat.python import cp_model
D=os.path.join(os.environ.get('DATA_DIR','dataset/dataset-FinalHackathon-main'),'')
def env(sym): os.environ.update(PER='0',P2=str(int(sym)),ENDS='0')
def select(job,cols,nm,threads,seconds=1.5):
    m=cp_model.CpModel(); V=[]
    for k,c in cols.items():
        cnt=c['cnt']; ub=min(o//x for o,x in zip(job.order,cnt) if x)
        if ub<1: continue
        p=m.new_int_var(0,ub,''); u=m.new_bool_var(''); m.add(p>=1).only_enforce_if(u); m.add(p==0).only_enforce_if(~u); V.append((k,cnt,p,u,c['L']))
    for i,o in enumerate(job.order): m.add(sum(v[1][i]*v[2] for v in V)==o)
    m.add(sum(v[3] for v in V)<=nm); m.minimize(sum(round(v[4]*100)*v[2] for v in V))
    sv=cp_model.CpSolver(); sv.parameters.max_time_in_seconds=seconds; sv.parameters.num_workers=threads
    if sv.solve(m) not in (cp_model.OPTIMAL,cp_model.FEASIBLE): return None
    return sorted(((v[0],sv.value(v[2])) for v in V if sv.value(v[2])),key=lambda t:-t[1]*cols[t[0]]['L'])
def improve(data,plans,TB,threads,seed,log):
    t0=time.time(); left=lambda:TB-(time.time()-t0); env(0); job=api.Job(data,'free_180',None,None,None,None); W=job.W
    area=lambda cnt:sum(a*x for a,x in zip(job.areas,cnt))/W; cols={}
    for pl in plans:                                   # every layout the base solver made is a column
        if not pl['valid']: continue
        for m in pl['markers']:
            cnt=tuple(m['ratio'].get(z,0) for z in job.sizes); P=[q for q in pl['result']['placements'] if q['marker_id']==m['marker_id']]
            L=max(v[0] for q in P for v in q['vertices']); k=('n',cnt)
            if k not in cols or L<cols[k]['L']: cols[k]={'cnt':cnt,'L':L,'P':P}
    best=plans[0]; base=[(('n',tuple(m['ratio'].get(z,0) for z in job.sizes)),m['plies']) for m in best['markers']]
    cost=lambda pl:sum(cols[k]['L']*p for k,p in pl); nm=max(4,len(base)); cur=base; start=cost(base)
    def replan():
        nonlocal cur
        s=select(job,cols,nm,threads)
        if s and cost(s)<cost(cur): cur=s
    env(1); S=api.Core(job,threads,seed); env(0); os.environ['SEEDALL']='1'; N=api.Core(job,threads,seed); os.environ.pop('SEEDALL'); ver={}
    def got(m):
        S._send(f'GET {m}'); n,L=S._line(); P=[]
        for _ in range(int(n)):
            t,s,r,x,y=S._line(); q=job.pieces[int(t)]
            P.append({'set_id':int(s)+1,'size':q['size'],'piece_id':q['id'],'vertices':api.place(q['vertices'],180 if r=='1' else 0,float(x),float(y))})
        return P,float(L)+.0025
    def sym(h,sec,fresh=False):
        k=('s',tuple(2*x for x in h)); ver[h]=ver.get(h,0)+int(fresh); m=S.marker(h,ver[h]); S.race([[(m,1)]],sec); P,L=got(m); n=sum(h)
        if P and (k not in cols or L<cols[k]['L']-1e-3):
            Q=P+[{**q,'set_id':q['set_id']+n,'vertices':[[round(L-x,6),round(W-y,6)] for x,y in q['vertices']]} for q in P]
            cols[k]={'cnt':k[1],'L':max(v[0] for q in Q for v in q['vertices']),'P':Q}; return True
        return False
    def nor(cnt,sec):
        """free nesting that continues from the best layout known for this ratio, symmetric or not"""
        k=('n',cnt); y=cols.get(('s',cnt)); c=cols.get(k)
        if y and (c is None or y['L']<c['L']-1e-3): c=y
        if k not in live or c['L']<live[k][1]-1e-3:
            its=job.items(cnt); pos={}
            for q in c['P']: t=ix[q['size'],q['piece_id']]; pos.setdefault(t,[]).append(api.pose(job.pieces[t]['vertices'],q['vertices']))
            m=N.add((k,len(N.ids)),its); ok=N.start_from(m,[pos[t[0]].pop() for t in its]); live[k]=[m,c['L']]
            if not ok: log.append(('warm start refused',cnt))
        m=live[k][0]; N.race([[(m,1)]],sec); P=N.placements(m); L=max(v[0] for q in P for v in q['vertices']) if P else 1e18; live[k][1]=min(L,live[k][1])
        if L<c['L']-1e-3: cols[k]={'cnt':cnt,'L':L,'P':P}; return True
        return False
    ix={(q['size'],q['id']):i for i,q in enumerate(job.pieces)}; live={}
    try:
        S.ready(); N.ready(); pcs=lambda c:sum(x*sum(q['quantity'] for q in job.pieces if q['size']==z) for z,x in zip(job.sizes,c))
        ideal=sum(a*o for a,o in zip(job.areas,job.order))/W; K=len(job.order); arms={}; dbl=lambda h:tuple(2*x for x in h); fits=lambda h:all(2*x<=o for x,o in zip(h,job.order))
        def share(c): return min(1.0,area(c)*min(o//x for o,x in zip(job.order,c) if x)/ideal)
        def refresh():                                 # arms: polish a marker of the plan, or search a half-turn marker
            for k,q in cur:
                c=k[1]; v=q*cols[k]['L']; arms.setdefault(('polish',c),v*.006)
                for h in ([tuple(x//2 for x in c)] if all(x%2==0 for x in c) else [])+[c]:
                    if fits(h) and pcs(dbl(h))<=150: arms.setdefault(('sym',h),v*.005)
        refresh()
        for z in range(K):
            h=tuple(int(z==y) for y in range(K))
            if fits(h): arms.setdefault(('sym',h),ideal*share(dbl(h))*.004)
        n_try={}; unit=max(4.0,TB*.06)
        while left()>7:
            planned={k[1]:q for k,q in cur}; rate=lambda a:arms[a]/max(.6,min(2.0,pcs(a[1] if a[0]=='polish' else dbl(a[1]))/60))
            a=max((a for a in arms if a[0]=='sym' or a[1] in planned),key=rate); c=a[1] if a[0]=='polish' else dbl(a[1])
            sec=min(unit*max(.6,min(2.0,pcs(c)/60)),left()-3); before=cost(cur); n_try[a]=n_try.get(a,0)+1
            if a[0]=='polish': nor(c,sec); replan(); seen=before-cost(cur); arms[a]=.35*arms[a]+.65*seen
            else:
                sym(a[1],sec,fresh=n_try[a]%3==0); replan(); seen=before-cost(cur); us=area(c)/cols['s',c]['L'] if ('s',c) in cols else 0; ref=ideal/cost(cur)
                arms[a]=.35*arms[a]+.65*max(seen,0) if us>ref-.012 else 0   # hopeless symmetric ratios are dropped after one look
                if seen>0: arms['polish',c]=max(arms.get(('polish',c),0),seen*.5)
            refresh(); log.append((a[0],c,round(sec,1),round(ideal/before*100,3),round(ideal/cost(cur)*100,3)))
    finally:
        S.__exit__(); N.__exit__()
    if cost(cur)>=start-1: return best['result'],False,log   # gate: under 1 mm of fabric is not an improvement
    res={'markers':[],'placements':[]}
    for i,(k,p) in enumerate(cur,1):
        res['markers'].append({'marker_id':i,'spreads':[p]}); res['placements']+=[{**q,'marker_id':i} for q in cols[k]['P']]
    err,_=api.validate(job.data,json.loads(json.dumps(res)))
    if err: log.append(('REJECTED',err[:2])); return best['result'],False,log
    return res,True,log
def main():
    """python plus.py DATASET SEED TA TB THREADS chain|control   (chain: TA seconds of the base solver, then TB more of improvement)"""
    n,seed,TA,TB,th,mode=sys.argv[1],int(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4]),int(sys.argv[5]),sys.argv[6]; t=time.time(); env(0); f=D+n+'.json'; pre=f'{H}/{os.environ.get("TAG","")}plus_{n}_{seed}_{th}_'
    if len(sys.argv)>7:                                # stage 2 only: continue from the base result this pipeline just produced
        job=api.Job(f,'free_180',None,None,None,None); plans=[api.describe(job,'base',json.load(open(pre+'control.result.json')),0)]
    else:
        os.environ['NEST_CORE']=os.path.join(H,'..','solver','core','nest.exe' if os.name=='nt' else 'nest'); plans=api.solve_order(f,seconds=TA,threads=th,seed=seed)['plans']; os.environ.pop('NEST_CORE')
        json.dump(plans[0]['result'],open(pre+'control.result.json','w'))
    out,acc,log=(plans[0]['result'],None,[]) if mode=='control' else improve(f,plans,TB,th,seed,[])
    g=pre+('plus' if mode=='chain' else mode)+'.result.json'; json.dump(out,open(g,'w')); err,st=validate_file(f,g)
    json.dump({'n':n,'base':plans[0]['kpis']['util'],'final':st['util'],'fabric':st['fabric_m'],'errors':err,'accepted':acc,'sec':time.time()-t,'log':log},open(g.replace('.result','.log'),'w'))
    print(n,round(plans[0]['kpis']['util'],3),'->',round(st['util'],3),'errors',len(err),'accepted',acc,round(time.time()-t),'s',flush=True)
main()
