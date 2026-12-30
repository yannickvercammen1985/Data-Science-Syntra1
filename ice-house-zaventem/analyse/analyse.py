import pandas as pd, numpy as np, heapq, json, sys
B=sys.argv[1] if len(sys.argv)>1 else 'de-ice/data/'
def load():
    f=pd.read_parquet(B+'final_flights.parquet'); m=lambda a,b:(f[a]-f[b]).dt.total_seconds()/60
    f['proc']=m('DEPARTURE_TIME','DE_ICING_START')-f.DRIVING_TIME-f.TAXI_TIME; f['wait']=m('DE_ICING_START','SCHEDULED_LOCAL_DTTM')
    f['ready']=(f.SCHEDULED_LOCAL_DTTM-f.DATE).dt.total_seconds()/60
    n=f[f.DE_ICING_COMPANY.notna()].copy(); n['k']=np.where(n.SUBTYPE.isin(['D','E','F']),2,1); n['lh']=n.LONG_HAUL_IND=='L'; n['canc']=n.DE_ICING_START.isna()
    g=n.groupby(['DATE','DE_ICING_COMPANY','SUBTYPE']).proc.transform('median'); n['proc']=n.proc.fillna(g).fillna(n.groupby('SUBTYPE').proc.transform('median')); return f,n
def busy(g):
    b=np.zeros(3000); d=g[~g.canc]
    for s,p,k in zip(d.ready+d.wait,d.proc,d.k): b[int(round(s)):int(round(s+p))]+=k
    return b
def sim(g,trucks,chg,rule,mx=180):
    R=g.ready.to_numpy();P=g.proc.to_numpy();K=g.k.to_numpy();L=g.lh.to_numpy(); o=np.argsort(R,kind='stable'); a=0;N=len(o);W=[];free=trucks;H=[];st=np.full(N,np.nan);now=0
    def key(i):
        if rule=='nu': return (not L[i],K[i]==1,R[i])
        w=now-R[i]; return (0,-w) if w>45 else (1,P[i]*K[i]-0.2*w)
    while a<N or W:
        c=[]
        if a<N:c.append(R[o[a]])
        if H:c.append(H[0][0])
        s=[R[i]+mx for i in W if not L[i]]
        if s:c.append(min(s))
        now=max(now,min(c))
        while a<N and R[o[a]]<=now: W.append(o[a]);a+=1
        while H and H[0][0]<=now: free+=heapq.heappop(H)[1]
        W=[i for i in W if L[i] or now-R[i]<mx]
        for i in sorted(W,key=key):
            k=min(K[i],trucks)
            if k<=free: W.remove(i);st[i]=now;free-=k;heapq.heappush(H,(now+P[i]+chg,k))
            elif (L[i] if rule=='nu' else now-R[i]>45): break
    return st-R
if __name__=='__main__':
    f,n=load(); H=['SwissPort','AviaPartner']; rows=[]
    S={'nabootsing':(6,'nu',0),'volgorde':(6,'ice',0),'volgorde+rijden':(3,'ice',0),'delen':(6,'ice',1),'delen+rijden':(3,'ice',1)}
    for d,g in n.groupby('DATE'):
        T={h:int(busy(g[g.DE_ICING_COMPANY==h]).max()) for h in H}; r=dict(datum=d.date().isoformat(),nodig=len(g),geannuleerd=int(g.canc.sum()),lh=int(g.lh.sum()),trucks_SP=T[H[0]],trucks_AP=T[H[1]],wacht_echt=float(g.wait.sum()),wacht_lh_echt=float(g.wait[g.lh].sum()))
        vrij=0.
        for h in H:   # minuten wachten terwijl genoeg eigen trucks niet aan het spuiten waren
            q=g[g.DE_ICING_COMPANY==h]; b=busy(q)
            for rd,wt,k in zip(q.ready[~q.canc],q.wait[~q.canc],q.k[~q.canc]): vrij+=(b[int(round(rd)):int(round(rd+wt))]+k<=T[h]).sum()
        r['wacht_terwijl_truck_vrij']=vrij
        for s,(c,rule,pool) in S.items():
            parts=[(g,max(1,sum(T.values())))] if pool else [(g[g.DE_ICING_COMPANY==h],max(1,T[h])) for h in H]
            w=c_=l=0
            for q,t in parts:
                if len(q):
                    x=sim(q,max(t,q.k.max()),c,rule); w+=np.nansum(x); c_+=int(np.isnan(x).sum()); l+=np.nansum(x[q.lh.to_numpy()])
            r['wacht_'+s]=w; r['canc_'+s]=c_; r['lh_'+s]=l
        rows.append(r)
    D=pd.DataFrame(rows); D.to_csv('docs/analyse_per_dag.csv',index=False)
    pd.set_option('display.width',200)
    D['zwaar']=pd.cut(D.nodig,[0,50,200,400,600],labels=['<50','50-200','200-400','>400'])
    print(D[['geannuleerd','canc_nabootsing']].corr().iloc[0,1],D[['wacht_echt','wacht_nabootsing']].corr().iloc[0,1])
    a=D.drop(columns='datum').groupby('zwaar',observed=True).sum().T; a['tot']=a.sum(axis=1); a.loc['dagen']=[*D.zwaar.value_counts().reindex(a.columns[:-1]),len(D)]; print(a.round(0).astype(int))
    print(D[D.datum=='2022-12-14'].T)
    z=n[~n.canc]; print('direct gestart',(z.wait<=0).mean()); print('block-sched zonder ijs', ((f.BLOCK_TIME-f.SCHEDULED_LOCAL_DTTM).dt.total_seconds()/60)[f.DE_ICING_COMPANY.isna()].describe().round(1).to_dict())
