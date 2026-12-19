"""Steady level-road model. SI force units; energy measured at battery."""
def energy(cd, area, kg, crr, speed, temp):
    v = speed / 3.6
    density = 1.225 * 288.15 / (273.15 + temp)
    drag = 0.5 * density * cd * area * v**2
    roll = kg * 9.81 * crr
    hvac = .45 + .115 * max(18-temp,0) + .105 * max(temp-23,0)
    aero = drag / (3.6*.91)
    tyres = roll / (3.6*.91)
    cabin = 1000*hvac/speed
    return dict(wh=aero+tyres+cabin,drag=drag,aero=aero,tyres=tyres,cabin=cabin,hvac=hvac)

def curve(soc, peak):
    return peak if soc<=55 else peak*(1-.82*(soc-55)/45)

def charge_minutes(start,end,pack,peak,station):
    # Integrate reciprocal power exactly. The active cap is constant until
    # the vehicle's taper falls below the station power, then linear in SOC.
    from math import log
    cap=min(station,peak)
    knee=55+45*(1-cap/peak)/.82
    constant=max(0,min(end,knee)-start)/cap
    lo=max(start,knee)
    taper=45/(peak*.82)*log(curve(lo,peak)/curve(end,peak)) if end>lo else 0
    return .6*pack*(constant+taper)

def plan(stations,legs,pack,peak):
    # States are departure SOC at each station. Keep minimum total dwell.
    # Direct edges may skip stations. All paths travel the same corridor.
    dest=legs[-1]['end']
    nodes=[dict(km=0,name='Start')]+[s for s in stations if s['km']<dest]+[dict(km=dest,name='Finish')]
    def used(x):
        return sum(max(0,min(x,l['end'])-l['start'])*l['wh'] for l in legs)/(10*pack)
    burns=[used(s['km']) for s in nodes]
    states=[{} for _ in nodes]
    states[0][90]=(0,[])
    for j in range(1,len(nodes)):
        station=nodes[j]
        # At each SOC target, the cheapest arrival may come from any earlier stop.
        for i in range(j):
            burn=burns[j]-burns[i]
            for soc,(cost,path) in states[i].items():
                arrival=soc-burn
                if arrival<10-1e-8: continue
                if j==len(nodes)-1:
                    if cost<states[j].get(0,(float('inf'),))[0]:
                        states[j][0]=(cost,path)
                    continue
                # Integer targets, 2% steps plus 95%. Reuse integrated intervals.
                previous=arrival
                wait=4
                for target in [*range(12,95,2),95]:
                    if target<=arrival: continue
                    wait+=charge_minutes(previous,target,pack,peak,station['kw'])
                    previous=target
                    if cost+wait<states[j].get(target,(float('inf'),))[0]:
                        stop=dict(**station,arrival=arrival,depart=target,minutes=wait)
                        states[j][target]=(cost+wait,path+[stop])
    return states[-1].get(0)
