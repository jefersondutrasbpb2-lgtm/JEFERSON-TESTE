<?php
// API da Escala do Louvor no servidor da igreja.
//
//   GET  api.php?acao=versao      marca da última alteração (para conferir sem baixar tudo)
//   GET  api.php?acao=tudo        dados, escalas e respostas
//   GET  api.php?acao=respostas   só as respostas de disponibilidade
//   POST api.php?acao=entrar      {pin}  confere o PIN da liderança
//   POST api.php?acao=gravar      {colecao, id, dados}
//   POST api.php?acao=apagar      {colecao, id}  (o que sai vai para a lixeira por 30 dias)
//   GET  api.php?acao=lixeira     o que foi apagado nos últimos 30 dias
//   POST api.php?acao=restaurar   {chave}  devolve um item da lixeira
//   GET  api.php?acao=backups     dias com cópia guardada
//   GET  api.php?acao=backup&dia=AAAA-MM-DD   o banco como estava nesse dia
//
// Liderança: se existir escala-dados/lideres.php (com o mesmo cabeçalho de banco.php e depois um JSON
// {"Nome": "PIN", ...}), só quem manda um desses PINs (cabeçalho X-Escala-Pin) altera dados e
// escalas ou apaga algo; os demais só gravam a própria disponibilidade (respostas). PINs escritos
// às claras são trocados pelo hash no primeiro uso. Sem esse arquivo, o app continua aberto.
// Toda gravação fica anotada em escala-dados/registro.php (quem, quando, o quê).
//
// Os dados ficam num arquivo fora da pasta pública quando dá (domains/<domínio>/escala-dados/);
// se não der, em _dados/ ao lado, protegido. O arquivo começa com um trecho PHP que encerra a
// execução, para nunca ser entregue como texto. A cada dia com alteração fica uma cópia do banco
// como estava antes (backup-AAAA-MM-DD.php); as dos últimos 60 dias são mantidas.

declare(strict_types=1);

const COLECOES = ['dados', 'escalas', 'respostas'];
const SECOES = ['config', 'pessoas', 'musicas', 'cultos'];
const CABECA = "<?php exit; ?>\n";
const LIMITE = 2_000_000;
const DIAS_DE_BACKUP = 60;
const DIAS_NA_LIXEIRA = 30;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function responder(int $status, array $corpo): never
{
    http_response_code($status);
    echo json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function pastaDados(): string
{
    foreach ([dirname(__DIR__, 2) . '/escala-dados', __DIR__ . '/_dados'] as $pasta) {
        if (is_dir($pasta) || @mkdir($pasta, 0700, true)) {
            if (is_writable($pasta)) {
                if (str_starts_with($pasta, __DIR__) && !is_file("$pasta/.htaccess")) {
                    file_put_contents("$pasta/.htaccess", "Require all denied\nDeny from all\n");
                }
                return $pasta;
            }
        }
    }
    responder(500, ['erro' => 'sem_pasta', 'mensagem' => 'Não há onde guardar os dados no servidor.']);
}

function lerArquivo(string $arquivo): ?array
{
    if (!is_file($arquivo)) return null;
    $texto = (string) file_get_contents($arquivo);
    if (str_starts_with($texto, CABECA)) $texto = substr($texto, strlen(CABECA));
    $dados = json_decode($texto, true);
    return is_array($dados) ? $dados : null;
}

/** Guarda, uma vez por dia, o banco como estava antes da primeira alteração do dia. */
function backupDoDia(string $pasta, string $arquivo): void
{
    $copia = "$pasta/backup-" . date('Y-m-d') . '.php';
    if (is_file($copia) || !is_file($arquivo)) return;
    copy($arquivo, $copia);
    foreach (glob("$pasta/backup-*.php") ?: [] as $antiga) {
        if (filemtime($antiga) < time() - DIAS_DE_BACKUP * 86400) unlink($antiga);
    }
}

/** Lê o banco; com $mudar, altera e grava sob trava exclusiva. */
function banco(?callable $mudar = null): array
{
    $pasta = pastaDados();
    $arquivo = "$pasta/banco.php";
    $trava = fopen($arquivo . '.lock', 'c');
    flock($trava, $mudar ? LOCK_EX : LOCK_SH);
    try {
        $banco = lerArquivo($arquivo) ?? lerArquivo(__DIR__ . '/semente.php') ?? [];
        foreach (COLECOES as $c) $banco[$c] = $banco[$c] ?? [];
        if ($mudar) {
            backupDoDia($pasta, $arquivo);
            $banco = $mudar($banco);
            $json = json_encode($banco, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $temporario = $arquivo . '.tmp';
            file_put_contents($temporario, CABECA . $json);
            rename($temporario, $arquivo);
        }
        return $banco;
    } finally {
        flock($trava, LOCK_UN);
        fclose($trava);
    }
}

function marca(): string
{
    $arquivo = pastaDados() . '/banco.php';
    clearstatcache(true, $arquivo);
    return is_file($arquivo) ? filemtime($arquivo) . '-' . filesize($arquivo) : '0';
}

/** Os PINs da liderança, ou null se a liderança ainda não foi configurada. */
function lideres(): ?array
{
    $dados = lerArquivo(pastaDados() . '/lideres.php');
    return $dados ?: null;
}

/** Nome do líder dono do PIN, ou null. Troca PINs às claras pelo hash. */
function liderDoPin(string $pin): ?string
{
    $lista = lideres();
    if (!$lista || !preg_match('/^\d{4,8}$/', $pin)) return null;
    $achou = null;
    $mudou = false;
    foreach ($lista as $nome => $guardado) {
        $guardado = (string) $guardado;
        $hash = str_starts_with($guardado, '$2y$') || str_starts_with($guardado, '$argon');
        if (!$hash) { $lista[$nome] = password_hash($guardado, PASSWORD_DEFAULT); $mudou = true; }
        if ($hash ? password_verify($pin, $guardado) : hash_equals($guardado, $pin)) $achou = (string) $nome;
    }
    if ($mudou) file_put_contents(pastaDados() . '/lideres.php', CABECA . json_encode($lista, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $achou;
}

function registrar(string $quem, string $acao, string $colecao, string $id): void
{
    $linha = json_encode(['em' => date('c'), 'quem' => $quem, 'acao' => $acao, 'colecao' => $colecao, 'id' => $id], JSON_UNESCAPED_UNICODE);
    $arquivo = pastaDados() . '/registro.php';
    if (!is_file($arquivo)) file_put_contents($arquivo, CABECA);
    file_put_contents($arquivo, $linha . "\n", FILE_APPEND | LOCK_EX);
}

/** Lixeira em arquivo à parte (não pesa no "tudo"): chave => {colecao, id, dados, em, quem}. */
function lixeira(?callable $mudar = null): array
{
    $arquivo = pastaDados() . '/lixeira.php';
    $trava = fopen($arquivo . '.lock', 'c');
    flock($trava, $mudar ? LOCK_EX : LOCK_SH);
    try {
        $itens = lerArquivo($arquivo) ?? [];
        $limite = date('c', time() - DIAS_NA_LIXEIRA * 86400);
        $itens = array_filter($itens, fn ($x) => is_array($x) && ($x['em'] ?? '') >= $limite);
        if ($mudar) {
            $itens = $mudar($itens);
            $temporario = $arquivo . '.tmp';
            file_put_contents($temporario, CABECA . json_encode($itens, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            rename($temporario, $arquivo);
        }
        return $itens;
    } finally {
        flock($trava, LOCK_UN);
        fclose($trava);
    }
}

function paraObjeto(array $banco): array
{
    foreach (COLECOES as $c) if (!$banco[$c]) $banco[$c] = new stdClass();
    return $banco;
}

function corpo(): array
{
    $texto = file_get_contents('php://input', false, null, 0, LIMITE + 1);
    if ($texto === false || strlen($texto) > LIMITE) responder(413, ['erro' => 'invalid_argument', 'mensagem' => 'Dados grandes demais.']);
    $dados = json_decode($texto, true);
    if (!is_array($dados)) responder(400, ['erro' => 'invalid_argument', 'mensagem' => 'Pedido inválido.']);
    return $dados;
}

function validarId(string $colecao, mixed $id): string
{
    if (!in_array($colecao, COLECOES, true)) responder(400, ['erro' => 'invalid_argument', 'mensagem' => 'Coleção desconhecida.']);
    if (!is_string($id) || !preg_match('/^[A-Za-z0-9_.-]{1,120}$/', $id)) responder(400, ['erro' => 'invalid_argument', 'mensagem' => 'Identificador inválido.']);
    if ($colecao === 'dados' && !in_array($id, array_merge(SECOES, ['liturgias', 'oficiais']), true)) responder(400, ['erro' => 'invalid_argument', 'mensagem' => 'Seção desconhecida.']);
    return $id;
}

$acao = $_GET['acao'] ?? '';
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

/** Líder que fez o pedido (pelo PIN no cabeçalho), conferido só quando preciso. */
function liderAtual(): ?string
{
    static $conferido = false, $nome = null;
    if (!$conferido) { $conferido = true; $nome = liderDoPin((string) ($_SERVER['HTTP_X_ESCALA_PIN'] ?? '')); }
    return $nome;
}

$exigeLider = function (): void {
    if (lideres() !== null && liderAtual() === null) responder(403, ['erro' => 'permission-denied', 'mensagem' => 'Só a liderança faz isto.']);
};

if ($metodo === 'GET' && $acao === 'lixeira') {
    $exigeLider();
    $lista = [];
    foreach (lixeira() as $chave => $x) $lista[] = ['chave' => $chave, 'colecao' => $x['colecao'], 'id' => $x['id'], 'em' => $x['em'], 'quem' => $x['quem'] ?? '', 'dados' => $x['dados']];
    usort($lista, fn ($a, $b) => strcmp($b['em'], $a['em']));
    responder(200, ['itens' => $lista]);
}
if ($metodo === 'GET' && $acao === 'backups') {
    $exigeLider();
    $dias = [];
    foreach (glob(pastaDados() . '/backup-*.php') ?: [] as $f) {
        if (preg_match('/backup-(\d{4}-\d{2}-\d{2})\.php$/', $f, $m)) $dias[] = ['dia' => $m[1], 'tamanho' => filesize($f)];
    }
    usort($dias, fn ($a, $b) => strcmp($b['dia'], $a['dia']));
    responder(200, ['backups' => $dias]);
}
if ($metodo === 'GET' && $acao === 'backup') {
    $exigeLider();
    $dia = (string) ($_GET['dia'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dia)) responder(400, ['erro' => 'invalid_argument', 'mensagem' => 'Dia inválido.']);
    $dados = lerArquivo(pastaDados() . "/backup-$dia.php");
    if ($dados === null) responder(404, ['erro' => 'not-found', 'mensagem' => 'Não há cópia desse dia.']);
    foreach (COLECOES as $c) $dados[$c] = $dados[$c] ?? [];
    responder(200, paraObjeto($dados));
}
if ($metodo === 'GET' && $acao === 'versao') responder(200, ['marca' => marca(), 'lideranca' => lideres() !== null]);
if ($metodo === 'GET' && $acao === 'tudo') responder(200, paraObjeto(banco()));
if ($metodo === 'GET' && $acao === 'respostas') responder(200, ['respostas' => paraObjeto(banco())['respostas']]);
if ($metodo !== 'POST') responder(405, ['erro' => 'metodo', 'mensagem' => 'Use POST.']);

// Pedidos que gravam só vêm da própria página.
$origem = $_SERVER['HTTP_ORIGIN'] ?? '';
$semPorta = fn (string $host) => strtolower(preg_replace('/:\d+$/', '', $host));
if ($origem !== '' && $semPorta((string) parse_url($origem, PHP_URL_HOST)) !== $semPorta($_SERVER['HTTP_HOST'] ?? '')) responder(403, ['erro' => 'origem', 'mensagem' => 'Origem não permitida.']);

$pedido = corpo();

if ($acao === 'restaurar') {
    $exigeLider();
    $chave = (string) ($pedido['chave'] ?? '');
    $item = lixeira()[$chave] ?? null;
    if (!$item) responder(404, ['erro' => 'not-found', 'mensagem' => 'Esse item não está mais na lixeira.']);
    banco(function (array $banco) use ($item) {
        if (isset($banco[$item['colecao']][$item['id']])) responder(409, ['erro' => 'existe', 'mensagem' => 'Já existe um item com esse nome. Nada foi trocado.']);
        $banco[$item['colecao']][$item['id']] = $item['dados'];
        return $banco;
    });
    lixeira(function (array $itens) use ($chave) { unset($itens[$chave]); return $itens; });
    registrar(liderAtual() ?? 'integrante', 'restaurar', $item['colecao'], $item['id']);
    responder(200, ['ok' => true, 'marca' => marca()]);
}

if ($acao === 'entrar') {
    if (lideres() === null) responder(200, ['ok' => true, 'nome' => '', 'lideranca' => false]);
    $nome = liderDoPin((string) ($pedido['pin'] ?? ''));
    if ($nome === null) { usleep(800000); responder(403, ['erro' => 'pin', 'mensagem' => 'PIN incorreto.']); }
    responder(200, ['ok' => true, 'nome' => $nome, 'lideranca' => true]);
}

if ($acao === 'gravar' || $acao === 'apagar') {
    $colecao = (string) ($pedido['colecao'] ?? '');
    $id = validarId($colecao, $pedido['id'] ?? null);
    if (lideres() !== null && liderAtual() === null && ($acao === 'apagar' || $colecao !== 'respostas')) {
        responder(403, ['erro' => 'permission-denied', 'mensagem' => 'Só a liderança altera a escala.']);
    }
    banco(function (array $banco) use ($acao, $colecao, $id, $pedido) {
        if ($acao === 'apagar') {
            if (isset($banco[$colecao][$id])) {
                $velho = $banco[$colecao][$id];
                lixeira(function (array $itens) use ($colecao, $id, $velho) {
                    $itens["$colecao:$id:" . time()] = ['colecao' => $colecao, 'id' => $id, 'dados' => $velho, 'em' => date('c'), 'quem' => liderAtual() ?? 'integrante'];
                    return $itens;
                });
            }
            unset($banco[$colecao][$id]);
            return $banco;
        }
        $dados = $pedido['dados'] ?? null;
        if (!is_array($dados)) responder(400, ['erro' => 'invalid_argument', 'mensagem' => 'Dados inválidos.']);
        // Um aparelho com o app antigo não rebaixa a versão dos dados.
        if ($colecao === 'dados' && $id === 'config') {
            $antes = (int) ($banco['dados']['config']['versao'] ?? 0);
            if ((int) ($dados['versao'] ?? 0) < $antes) responder(409, ['erro' => 'versao', 'mensagem' => 'Este aparelho está com uma versão antiga do app. Recarregue a página.']);
        }
        $banco[$colecao][$id] = $dados;
        return $banco;
    });
    registrar(liderAtual() ?? 'integrante', $acao, $colecao, $id);
    responder(200, ['ok' => true, 'marca' => marca()]);
}

responder(400, ['erro' => 'acao', 'mensagem' => 'Ação desconhecida.']);
