# Gevoeligheid en alternatieve verklaringen. Draai vanuit de projectmap, na analyse.py.
from analyse import *
f,n=load(); H=['SwissPort','AviaPartner']; no=f[f.DE_ICING_COMPANY.isna()]; late=((no.BLOCK_TIME-no.SCHEDULED_LOCAL_DTTM).dt.total_seconds()/60).dropna().to_numpy()
import analyse as A
def run(n,c,rule,pool,mx=180,plus=0,cap=None):
    w=canc=lw=l60=0;G={'<50':[0,0],'50-200':[0,0],'200-400':[0,0],'>400':[0,0]}
    for d,g in n.groupby('DATE'):
        T={h:TR[(d,h)]+plus for h in H}; k='<50' if len(g)<=50 else '50-200' if len(g)<=200 else '200-400' if len(g)<=400 else '>400'
        for q,t in ([(g,sum(T.values()))] if pool else [(g[g.DE_ICING_COMPANY==h],T[h]) for h in H]):
            if len(q):
                x=sim(q,max(t,q.k.max()),c,rule,mx); W=np.nansum(x);C=int(np.isnan(x).sum());w+=W;canc+=C;lw+=np.nansum(x[q.lh.to_numpy()]);G[k][0]+=W;G[k][1]+=C
    return dict(wacht=round(w),canc=canc,lh=round(lw/1504,1),eq=round(w+180*canc),groep={k:(round(v[0]),v[1]) for k,v in G.items()})
TR={(d,h):max(1,int(busy(g[g.DE_ICING_COMPANY==h]).max())) for d,g in n.groupby('DATE') for h in H}
for nm,a in {'nu':(6,'nu',0),'nu, 5 min':(5,'nu',0),'nu, 3 min':(3,'nu',0),'delen, zelfde volgorde':(6,'nu',1),'delen + 3 min':(3,'nu',1),'ice-volgorde':(6,'ice',0)}.items(): print(nm,run(n,*a))
print('mx120',run(n,6,'nu',0,120)['canc'],run(n,6,'nu',1,120)['canc'],'mx240',run(n,6,'nu',0,240)['canc'],run(n,6,'nu',1,240)['canc'])
print('+1 truck per handler',run(n,6,'nu',0,180,1))
# is de rest gewone vertraging? geef elk toestel een willekeurige gewone vertraging van een vlucht zonder ijs
rng=np.random.default_rng(1)
for s in range(3):
    z=n.copy(); L=rng.choice(late,len(z)); z['ready']=z.ready+L; tot=0;can=0
    for d,g in z.groupby('DATE'):
        for h in H:
            q=g[g.DE_ICING_COMPANY==h]
            if len(q): x=sim(q,max(TR[(d,h)],q.k.max()),6,'nu'); o=~np.isnan(x); tot+=np.nansum(x)+ (L[z.index.get_indexer(q.index)][o]).sum(); can+=(~o).sum()
    print('met gewone vertraging: wacht',round(tot),'echt',round(n.wait.sum()),'canc',can)
q=n[~n.canc].copy(); q['g']=q.groupby('DATE').wait.transform('size'); q['r']=pd.cut(q.g,[0,20,50,200,600]); print(q.groupby('r',observed=True).wait.agg(['size','median','mean'])); print('gewone', np.median(late),late.mean())
