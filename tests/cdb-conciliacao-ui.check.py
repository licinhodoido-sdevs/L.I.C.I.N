from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
import json, os, mimetypes
from pathlib import Path
dono='11111111-1111-4111-8111-111111111111'
a=dict(classe='renda_fixa',produto='CDB',emissor='Banco Fictício',data='2026-12-22',principal=2800,valorBruto=2800.96,dataValor='2026-12-22',vencimento='2028-12-12',percentualCdi=100)
b=dict(a,data='2026-12-23',principal=4000,valorBruto=6800.96,dataValor='2026-12-23',percentualCdi=105)
rows=[dict(ordem='1',id='a',dados=a),dict(ordem='2',id='b',dados=b)]
calls=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':360,'height':780})
    errs=[]
    page.on('pageerror', lambda e: errs.append(str(e)))
    def route(r):
        url=r.request.url
        if url.startswith('https://licin.test/'):
            path=Path.cwd()/urlparse(url).path.lstrip('/')
            if path.is_file(): return r.fulfill(status=200,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream',body=path.read_bytes())
            return r.fulfill(status=404,body='not found')
        path=urlparse(url).path
        if r.request.method=='OPTIONS':
            return r.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, GET, OPTIONS'})
        if '/auth/v1/token' in path:
            body=dict(access_token='fake-token',refresh_token='fake-refresh',expires_in=3600,user=dict(id=dono,email='teste@example.invalid'))
        elif path.endswith('/licin_listar'): body=rows
        elif path.endswith('/licin_vincular_cdb'):
            v=r.request.post_data_json;calls.append(v)
            assert v['p_destino']=='a' and v['p_origem']=='b'
            assert v['p_novo']['valorBruto']==6800.96 and v['p_novo']['principal']==6800
            rows[:]=[dict(ordem='1',id='a',dados=v['p_novo'])];body=None
        elif path.endswith('/licin_corrigir_movimento_cdb'):
            v=r.request.post_data_json;calls.append(v)
            assert v['p_movimento']=='b' and v['p_novo']['principal']==1800
            assert v['p_novo']['valorBruto']==1800.96
            rows[:]=[dict(ordem='1',id='a',dados=v['p_novo'])];body=None
        else: body=[]
        r.fulfill(status=200,content_type='application/json',body=json.dumps(body),headers={'access-control-allow-origin':'*'})
    page.route('**/*',route)
    page.goto('https://licin.test/index.html#resumo',wait_until='domcontentloaded')
    page.locator('#entrar-carteira').click()
    page.set_default_timeout(10000)
    page.locator('[data-login] [name=email]').fill('teste@example.invalid')
    page.locator('[data-login] [name=senha]').fill('senha-teste')
    page.locator('[data-login] button[type=submit]').click()
    page.wait_for_function("document.querySelector('#renda-fixa').textContent.includes('6.800,96')")
    page.evaluate("document.querySelector('#conta-dialog').close(); location.hash='ativos'")
    assert page.locator('#renda-fixa').locator('xpath=../thead/tr/th').all_inner_texts()==['Aplicação','Vencimento','Principal','Saldo bruto informado','Ações']
    assert page.locator('#renda-fixa tr').first.locator('td').count()==5
    assert page.locator('#renda-fixa tr').first.locator('button').count()==1, 'Uma única ação compacta por linha'
    page.locator('[data-cdb-opcoes="a"]').click()
    assert page.locator('#cdb-opcoes').is_visible()
    assert [b.inner_text() for b in page.locator('#cdb-opcoes [data-acao-cdb]').all()]==['Editar','Novo aporte','Atualizar saldo','Resgatar','Vincular aporte existente','Rendimento']
    assert page.locator('#renda-fixa tr').first.locator('button').evaluate("(e)=>getComputedStyle(e).whiteSpace")=='nowrap'
    for acao,dialogo in [('editar','operacao'),('aporte','cdb-movimento'),('saldo','cdb-movimento'),('resgate','cdb-movimento'),('grafico','cdb-rendimentos')]:
        page.locator('#cdb-opcoes [data-acao-cdb="'+acao+'"]').click()
        assert page.locator('#'+dialogo).is_visible(),acao
        page.locator('#'+dialogo+' [data-fechar]').first.click()
        page.locator('[data-cdb-opcoes="a"]').click()
    page.locator('#cdb-opcoes [data-acao-cdb="vincular"]').click()
    page.locator('#form-cdb-vinculo [name=origem]').select_option('b')
    assert '6.800,96' in page.inner_text('#cdb-vinculo-previa') and '0,96' in page.inner_text('#cdb-vinculo-previa')
    page.locator('#form-cdb-vinculo [name=confirmarVinculo]').check()
    page.locator('#form-cdb-vinculo button[type=submit]').click()
    page.wait_for_function("document.querySelector('#renda-fixa').querySelectorAll('tr').length===1 && document.querySelector('#renda-fixa').textContent.includes('6.800,96')")
    page.evaluate("location.hash='lancamentos'")
    page.locator('[data-cdb-corrigir="b"]').click()
    page.locator('#form-cdb-movimento [name=tipoCorrecao]').select_option('resgate')
    page.locator('#form-cdb-movimento [name=saldoBruto]').fill('1800.96')
    page.locator('#form-cdb-movimento [name=resgateBruto]').fill('1000')
    page.locator('#form-cdb-movimento [name=resgateLiquido]').fill('999.90')
    page.locator('#form-cdb-movimento [name="lote:a"]').fill('1000')
    page.locator('#form-cdb-movimento button[type=submit]').click()
    page.wait_for_function("document.querySelector('#renda-fixa').textContent.includes('1.800,96')")
    resgate=page.locator('#historico tr').filter(has_text='Resgate').first
    assert 'Bruto' in resgate.inner_text() and '1.000,00' in resgate.inner_text()
    assert 'Líquido recebido' in resgate.inner_text() and '999,90' in resgate.inner_text()
    assert 'Desconto total' in resgate.inner_text() and '0,10' in resgate.inner_text()
    page.evaluate("location.hash='ativos'")
    page.locator('[data-cdb-opcoes="a"]').click()
    page.evaluate("document.querySelector('[data-sair]').click()")
    page.wait_for_function("!document.querySelector('#cdb-opcoes').open && !document.querySelector('#cdb-opcoes').dataset.id && document.querySelector('#cdb-opcoes-detalhe').textContent === ''")
    assert len(calls)==2, calls
    assert not errs,errs
    print('Interface 360px: vínculo confirmado, saldo único, editar aporte em resgate, principal e saldo atualizados; sem rede real.')
    browser.close()
