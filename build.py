# 알고리즘을 페이지에 넣어 index.html을 만드는 빌드 스크립트
import os
d=os.path.dirname(os.path.abspath(__file__))+'/'
a=open(d+'src/algo.js').read().split('\n')
a='\n'.join(l for l in a[1:] if not l.startswith('if(typeof module'))
open(d+'index.html','w').write(open(d+'src/page.html').read().replace('/*ALGO*/',a))
