"""Local randomised regression forest. Learn from simulated telemetry, offline."""
from random import Random
from physics import energy
from functools import lru_cache

def sample(r):
    row=[r.uniform(.48,1.4),r.uniform(14,47),r.uniform(40,130),r.uniform(-15,45)]
    area,roll,v,temp=row
    return row,energy(area,1,roll*100,0.01,v,temp)['wh']

def grow(rows,r,depth=0):
    if depth>=11 or len(rows)<10:
        return sum(y for x,y in rows)/len(rows)
    best=None
    for feature in r.sample(range(4),3):
        for _ in range(3):
            threshold=r.choice(rows)[0][feature]
            left=[]; right=[]; a=b=0
            for x,y in rows:
                if x[feature]<threshold:
                    left.append((x,y)); a+=y
                else:
                    right.append((x,y)); b+=y
            if not left or not right: continue
            # Maximising sum of squared group totals / size minimises squared error.
            score=a*a/len(left)+b*b/len(right)
            if best is None or score>best[0]:
                best=score,feature,threshold,left,right
    if best is None: return sum(y for x,y in rows)/len(rows)
    _,f,t,l,g=best
    return f,t,grow(l,r,depth+1),grow(g,r,depth+1)

def infer(forest,x):
    total=0
    for node in forest:
        while isinstance(node,tuple):
            f,t,l,g=node
            node=l if x[f]<t else g
        total+=node
    return total/len(forest)

@lru_cache(maxsize=1)
def train():
    r=Random(29)
    data=[sample(r) for _ in range(2400)]
    forest=[grow(r.choices(data,k=len(data)),r) for _ in range(12)]
    test=[sample(r) for _ in range(400)]
    mae=sum(abs(y-infer(forest,x)) for x,y in test)/len(test)
    return forest,mae

def recommend(cd,area,kg,crr,legs):
    forest,mae=train()
    options=[]
    for delta in [0,5,10,15,20]:
        speeds=[max(40,l['speed']-delta) for l in legs]
        pred=actual=hours=0
        for l,v in zip(legs,speeds):
            km=l['end']-l['start']
            pred+=infer(forest,[cd*area,kg*crr,v,l['temp']])*km/1000
            actual+=energy(cd,area,kg,crr,v,l['temp'])['wh']*km/1000
            hours+=km/v
        options.append(dict(delta=delta,estimate=pred,kwh=actual,hours=hours))
    base=options[0]
    # Rank by ML prediction. Reject suggestions failing the physics cross-check.
    valid=[o for o in options if o['hours']<=base['hours']*1.15 and o['kwh']<=base['kwh']]
    win=min(valid,key=lambda o:o['estimate'])
    return dict(**win,mae=mae,saved=base['kwh']-win['kwh'],extra=(win['hours']-base['hours'])*60)
