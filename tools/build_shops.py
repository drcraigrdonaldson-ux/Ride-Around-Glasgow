"""Street-level business names and positions from the OpenStreetMap extract -> data/shops.json. Usage: build_shops.py map.osm"""
import sys, json, math, xml.etree.ElementTree as E
r = E.parse(sys.argv[1]).getroot(); N = {n.get('id'): (float(n.get('lat')), float(n.get('lon'))) for n in r.iter('node')}
AM = {'restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'bank', 'nightclub', 'pharmacy', 'theatre', 'cinema', 'gambling', 'casino', 'bureau_de_change', 'post_office', 'dentist', 'ice_cream', 'library', 'clinic', 'college', 'language_school'}
out = []
for e in list(r.iter('node')) + list(r.iter('way')):
    t = {x.get('k'): x.get('v') for x in e.iter('tag')}; n = t.get('name')
    if not n or t.get('level', '0').split(';')[0] not in ('0', '') or t.get('indoor') in ('yes', 'room') or t.get('shop') in ('vacant', 'mall'): continue
    if not ('shop' in t or t.get('amenity') in AM or t.get('tourism') in ('hotel', 'museum') or t.get('leisure') in ('adult_gaming_centre', 'fitness_centre', 'amusement_arcade')): continue
    p = [N[e.get('id')]] if e.tag == 'node' else [N[x.get('ref')] for x in e.iter('nd') if x.get('ref') in N]
    la = sum(a for a, _ in p) / len(p); lo = sum(b for _, b in p) / len(p)
    out.append([n, round((lo + 4.2525) * 111320 * math.cos(math.radians(55.86125)), 1), round(-(la - 55.86125) * 111195, 1)])
json.dump(out, open('data/shops.json', 'w'), ensure_ascii=False, separators=(',', ':')); print(len(out), 'names')
