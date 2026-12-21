---
title: "GitHub Actions Self-hosted Runner를 Azure Container Apps Jobs로 구성하기"
author: freeman9844
category: [Solution]
tag: [Azure Container Apps, GitHub Actions, Self-hosted Runner, KEDA, Managed Identity, Azure Storage]
image: assets/images/thumnails/aca-github-actions-runner.svg
image_alt: "GitHub Actions 대기열에서 Azure Container Apps Job과 일회용 runner로 이어지는 흐름"
toc: true
---
**GitHub Actions**는 빌드·테스트·배포를 자동화하는 GitHub의 CI/CD 플랫폼입니다. 워크플로에 적은 명령을 실제로 실행하는 환경을 *runner*라고 합니다. GitHub가 제공하는 GitHub-hosted runner를 쓸 수 있지만, 회사의 배포 대상이 사설 네트워크(VNet 또는 VPC) 안에 있다면 runner가 그 네트워크에 연결되어 있어야 합니다.

예를 들어 사설 네트워크를 통해서만 접근할 수 있는 Azure 리소스는 자격 증명이 있어도 공용 인터넷에서 바로 배포할 수 없습니다. GitHub-hosted runner를 허용된 네트워크에 연결하기 어렵다면, 그 네트워크에 **self-hosted runner**를 둘 수 있습니다. 배포가 잦지 않다면 이를 위해 VM을 계속 켜 둘 필요는 없습니다.

서버리스 컨테이너 서비스인 <strong>Azure Container Apps(ACA)</strong>의 **Jobs**를 사용하면 작업이 있을 때만 runner를 실행할 수 있습니다. 이 구성에서 <strong>KEDA(Kubernetes Event-driven Autoscaling)</strong>는 GitHub Actions 대기열을 주기적으로 확인합니다. 대기 중인 작업이 있으면 ACA가 필요한 만큼 runner를 띄우고, 각 runner는 작업 하나를 처리한 뒤 종료합니다.

이 아티클에서는 GitHub Actions self-hosted runner를 Azure Container Apps Jobs로 구성합니다. 앞서 설명한 대로 작업이 들어오면 runner가 자동으로 늘어나고, 대기열이 비고 진행 중인 작업이 모두 끝나면 다시 0개로 줄어드는지 직접 테스트해 보겠습니다.

> **직접 실습해 보세요: [Azure Container Apps GitHub Actions Runner 워크숍](https://github.com/freeman9844/aca-github-runner-workshop-private)**
>
> 공개 저장소에 단계별 가이드, runner 이미지 빌드 소스, 검증용 워크플로가 들어 있습니다. 이 글에서는 각 리소스의 역할과 설정이 연결되는 흐름, 실행 결과를 읽는 방법을 설명합니다. 빌드 소스는 워크숍에서 가져오되, Actions 워크플로는 **별도로 만든 비공개 실습 저장소**에서 실행합니다.

## 요약

- **대기열이 비고 처리 중인 작업까지 끝나면 runner는 0개로 돌아갑니다.** ACA의 이벤트 기반 Job이 KEDA를 통해 GitHub Actions 대기열을 확인하고, 작업이 있으면 runner를 시작
- **GitHub 인증과 Azure 인증을 분리합니다.** GitHub App은 대기열 조회와 runner 등록에, 관리 ID는 이미지 가져오기, Key Vault 참조, Blob 접근에 사용
- **VNet 연동이 모든 통신의 사설화를 뜻하지는 않습니다.** 실습은 서비스 엔드포인트와 리소스 방화벽으로 Storage와 Key Vault 접근을 제한합니다. GitHub 등 외부 서비스로의 아웃바운드 연결은 여전히 필요
- **Docker 데몬이 필요한 워크플로에는 맞지 않습니다.** 컨테이너 빌드가 필요하면 ACR Tasks 같은 외부 빌드 서비스로 분리하거나 다른 runner를 선택

실제 테스트를 위해서 GitHub App 과 키를 준비한 뒤 Azure 네트워크와 권한을 설정한 후 runner 이미지를 빌드해 Event Job 에 연결하고, GitHub에서 워크플로를 실행해 동작을 확인합니다.



## 어떤 runner를 선택할까?

사설 리소스에 접근할 필요가 없다면 GitHub-hosted runner가 가장 단순하지만 그렇지 않다면 하단과 같은 선택지가 존재합니다. (사설 네트워크 연결만 필요하다면, 조직의 플랜과 정책에서 [GitHub-hosted runner용 Azure 사설 네트워킹](https://docs.github.com/en/actions/concepts/runners/private-networking)을 사용할 수 있는지 먼저 살펴보세요.)


| 선택지                                                            | 잘 맞는 경우                                                 | 고려할 점                                        |
| -------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------- |
| ACA Jobs                                                       | 실행 빈도가 일정하지 않고, VNet 리소스에 접근하는 단일 작업을 일회용 runner로 처리할 때 | 큐 폴링과 컨테이너 시작 시간이 필요하며 Docker 데몬을 제공하지 않습니다. |
| VM 기반 self-hosted runner                                       | Docker 데몬, 호스트 설정, 캐시 재사용 또는 즉시 실행이 중요할 때               | VM 패치와 확장, 작업 공간 정리를 직접 관리합니다.               |
| Azure Kubernetes Service(AKS) + Actions Runner Controller(ARC) | 이미 Kubernetes를 운영하고 있고 여러 저장소의 runner를 중앙에서 관리할 때       | 클러스터와 ARC를 함께 운영해야 합니다.                      |


이번 아티클에서는 관리와 비용적 이점을 얻기 위해서 작업을 기다리는 동안 runner를 켜 두지 않도록 **ACA의 Consumption 프로필**을 사용했습니다. ACA 가 가진 가장 큰 이점은 대기열이 비고 진행 중인 작업도 끝나면 runner 는 0개로 줄어든다는 점입니다. CPU와 메모리는 [Job 복제본에 할당한 양과 실행 시간에 따라 과금](https://learn.microsoft.com/azure/container-apps/billing)되므로, 실행이 없는 동안에는 runner 컴퓨팅 비용이 발생하지 않기 때문에 배포가 간헐적이라면 대기 비용을 줄일 수 있고, 작업이 몰릴 때도 runner 전용 VM이나 Kubernetes 노드를 직접 증설할 필요가 없다는 이점을 가지고 있습니다.

다만 **runner 실행 수가 0이라고 전체 비용이 0인 것은 아니며** ACR, 로그 수집·보존 등 주변 리소스 비용은 별도로 계산해야 합니다.

## 아키텍처: 큐를 감시하는 쪽과 실행하는 쪽

GitHub의 `job`은 테스트나 배포처럼 runner 에 맡기는 작업입니다. ACA 의 Event Job 은 그 작업을 처리할 runner를 어떻게 시작할지 정하는 Azure 리소스입니다.


| 용어                            | 이 구성에서 가리키는 것                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| GitHub Actions workflow / job | 워크플로는 YAML 파일에 정의한 전체 자동화입니다. `job`은 runner 한 대에 배정되는 작업 단위입니다.                          |
| ACA Event Job / execution     | Event Job에는 이미지, 권한, 확장 규칙을 설정합니다. execution은 ACA가 그 설정에 따라 시작한 개별 실행입니다.                |
| Self-hosted runner            | ACA execution 안에서 동작하며 GitHub로부터 job을 받아 실행하는 프로세스입니다. `--ephemeral`로 등록하면 job 하나만 받습니다. |


![GitHub Actions 대기열, ACA Event Job, 일회용 runner와 ACR·Key Vault·Log Analytics·Blob Storage의 연결을 그린 구성도](../assets/images/freeman9844/aca-github-actions-runner/architecture.png)

*GitHub App 은 대기열 조회와 runner 등록에, 사용자 할당 관리 ID 는 Azure 리소스 접근에 사용하며 Event Jobs 는 하단과 같은 Life Cycle 을 가집니다.*

1. **대기:** 워크플로의 `runs-on: [aca-runner]`와 일치하는 runner가 없으면 GitHub가 job을 대기열에 넣습니다.
2. **확장:** ACA에 설정한 KEDA `github-runner` 스케일러가 GitHub API에서 이 저장소와 레이블의 대기 작업을 확인합니다. 대기 작업이 있으면 ACA가 Event Job execution을 시작합니다. GitHub가 ACA로 웹훅을 보내는 구조는 아닙니다.
3. **등록:** ACA는 관리 ID로 ACR에서 이미지를 가져오고 Key Vault에서 참조한 키를 초기화 스크립트에 전달합니다. 스크립트가 GitHub App으로 임시 토큰을 받아 runner를 등록하면, GitHub가 레이블이 일치하는 job을 배정합니다.
4. **실행·종료:** runner가 job 하나를 처리합니다. Blob이 필요한 단계에서는 GitHub 토큰이 아니라 Azure 관리 ID로 로그인합니다. 작업이 끝나면 runner와 ACA execution도 종료되고, 대기 작업이 없다면 추가로 실행되는 컨테이너는 없습니다.

이 실습에서 Storage와 Key Vault는 공개 엔드포인트를 그대로 사용하는 대신 서비스 엔드포인트를 설정하고 리소스 방화벽에서 ACA 서브넷의 요청만 허용합니다. 따라서 Private Endpoint나 Private DNS 영역은 만들지 않습니다.(실습의 단순화를 위해서) ACA 환경을 External로 구성해도 Event Job 자체에 인바운드 URL이 생기지는 않습니다. GitHub, Microsoft Entra ID, Azure Resource Manager, ACR, Azure Monitor에 연결하려면 아웃바운드 통신은 허용해야 합니다.

## 1. GitHub App 과 Key Vault 준비

KEDA가 대기열을 조회할 때와 runner가 GitHub에 등록할 때 모두 GitHub 인증이 필요합니다. 여기서는 **GitHub App**을 사용하고, App의 개인 키는 **Azure Key Vault**에 보관합니다. ACA는 관리 ID로 이 키를 참조하므로 키를 저장소나 이미지에 넣을 필요가 없이 보안에 안전하게 활용 가능합니다. (참고 자료의 Microsoft Learn 에는 개인 액세스 토큰(PAT)을 쓰는 예제가 있습니다. 이 글에서는 GitHub App이 그 역할을 맡으므로, PAT를 만들거나 설정하지 않습니다.)

앱을 만들고 설치할 권한이 있는 GitHub 조직에 실습용 **비공개 저장소**와 조직 소유 GitHub App을 만듭니다. 개인 계정이 아닌 조직의 **Settings → Developer settings → GitHub Apps → New GitHub App**으로 이동합니다.

![GitHub App 생성 양식에서 이름과 Homepage URL을 입력하는 화면](../assets/images/freeman9844/aca-github-actions-runner/github-app-create.png)


| 저장소 권한         | 범위             | 용도                              |
| -------------- | -------------- | ------------------------------- |
| Metadata       | Read-only      | 저장소 메타데이터 조회                    |
| Actions        | Read-only      | 대기 중인 GitHub Actions 작업 조회      |
| Administration | Read and write | 저장소 수준 runner 등록·제거 API에 필요한 권한 |




대기 작업은 KEDA 가 폴링하므로 앱 생성 화면의 **Webhook → Active** 체크를 해제합니다. 그리고, 앱을 만든 뒤 **Install App → Only select repositories** 에서 실습 저장소 하나만 선택합니다.

![GitHub App의 Only select repositories가 선택되어 있고 저장소 하나와 Actions·Metadata·Administration 권한이 표시된 화면](../assets/images/freeman9844/aca-github-actions-runner/github-app-install.png)


| 기록할 값                         | 어디서 얻는가                                        | 나중에 쓰는 곳                                 |
| ----------------------------- | ---------------------------------------------- | ---------------------------------------- |
| `GITHUB_OWNER`, `GITHUB_REPO` | 실습 저장소 URL의 `조직/저장소`                           | KEDA가 감시하고 runner가 등록할 저장소               |
| `GITHUB_APP_ID`               | GitHub App의 설정 화면                              | App JWT 발급과 KEDA 설정. Client ID와 다른 값입니다. |
| `GITHUB_APP_INSTALLATION_ID`  | **Install App**에서 해당 설치 상세 화면을 열었을 때 URL 끝의 숫자 | 설치 토큰 발급과 KEDA 설정                        |
| `KEY_VAULT_SECRET_URI`        | Key Vault에 PEM을 저장한 뒤 반환되는 secret URI          | ACA의 Key Vault 참조. PEM 본문이 아닙니다.         |




App ID는 **어떤 앱인지**, Installation ID는 **그 앱을 어디에 설치했는지**를 구분합니다. 4단계에서는 두 ID와 Key Vault의 secret URI를 ACA Job에 연결하며 개인 키 파일을 Job 설정에 직접 붙여 넣지는 않습니다.

Azure 명령은 Azure Cloud Shell이나 로컬 Bash에서 같은 세션으로 실행합니다. `$SUBSCRIPTION_ID`에 실습 구독 ID를 넣고 `az account set --subscription "$SUBSCRIPTION_ID"`로 구독을 선택합니다.

리소스를 만들고 역할을 할당할 권한이 있는 계정으로 실습 전용 리소스 그룹(`$RG`)을 만들고, 그 안에 **Azure RBAC** 권한 모델을 쓰는 Key Vault 를 준비합니다. 네트워크 접근이 허용된 운영자에게 `Key Vault Secrets Officer` 역할을 임시로 부여합니다. **서브넷 방화벽을 최종 적용하기 전에** PEM을 저장하고 설치를 확인하는 순서입니다. 이미 네트워크가 제한된 Vault라면 허용된 관리 환경을 사용하세요.

App 설정의 **Generate a private key** 에서 개인 키(PEM)를 내려받습니다.  그리고 개인 키를 화면에 출력하지 않고 파일에서 Key Vault로 저장합니다. (하단의 명령 참고)`$PEM_FILE`에 PEM 파일 경로를, `$KEY_VAULT`에 Key Vault 이름을 넣으세요. 오류가 나면 URI 변수가 비워지고 성공 메시지가 표시되면 다음 단계로 넘어갑니다.

```bash
if ! KEY_VAULT_SECRET_URI="$(az keyvault secret set \
  --vault-name "$KEY_VAULT" --name github-app-private-key \
  --file "$PEM_FILE" --query id --output tsv)" || [[ -z "$KEY_VAULT_SECRET_URI" ]]; then
  unset KEY_VAULT_SECRET_URI
  printf 'Key Vault secret URI를 확보하지 못했습니다. 오류를 해결한 뒤 이 단계를 다시 실행하세요.\n' >&2
else
  printf 'Key Vault에 GitHub App 키를 저장했습니다.\n'
fi
```

다시 한번 강조하지만, PEM을 GitHub 저장소, runner 이미지 또는 로그에 넣지 않습니다. 저장과 설치 확인을 마치면 임시 PEM 사본을 지우고, 2단계에서 관리 ID의 읽기 권한과 Vault 방화벽을 적용한 뒤 운영자의 임시 역할을 회수합니다.

![Azure Key Vault의 Secrets 목록에 github-app-private-key 항목이 Enabled로 표시된 화면](../assets/images/freeman9844/aca-github-actions-runner/key-vault-secret.png)

*Secrets 목록에서 이름과 Enabled 상태를 확인합니다. 비밀 값 자체를 열거나 복사할 필요는 없습니다.*

Job을 만들기 전에는 먼저 GitHub 화면에서 선택한 저장소가 하나인지 확인해야 합니다. 키까지 사전 검증하려면 App JWT로 설치 토큰을 발급하고 그 토큰으로 `GET /installation/repositories`를 호출해 지정한 저장소 하나만 보이는지 확인합니다. 이때도, 설치 토큰은 출력하거나 저장하지 않습니다. 혹시라도, 토큰 발급이 실패하면 ACA나 KEDA를 보기 전에 **PEM을 발급한 App과 Installation ID가 같은 설치를 가리키는지** 확인이 필요합니다.

## 2. Azure 네트워크와 관리 ID 구성

Azure 실습 환경을 구성하려면 아래 리소스가 필요합니다. VNet과 서브넷은 runner가 통신할 경로를 정하며 Azure Container Registry(ACR)는 runner 이미지를 보관하고, Storage의 Blob 컨테이너는 runner 에서 접근을 확인할 대상입니다. 이전의 1단계에서 준비한 Key Vault는 그대로 사용합니다.

1. **VNet과 ACA 전용 서브넷:** 실습에서는 같은 리전에 `10.20.0.0/16` VNet과 `10.20.0.0/27` 서브넷을 만들었습니다. ACA 워크로드 프로필 환경에서 이 서브넷을 쓰도록 `Microsoft.App/environments`에 위임합니다.
2. **서비스 엔드포인트와 ACA 환경:** 그 서브넷에 `Microsoft.Storage`, `Microsoft.KeyVault` 서비스 엔드포인트를 설정하고, ACA 환경의 인프라 서브넷으로 지정합니다. Log Analytics를 쓴다면 ACA 환경의 Azure Monitor 진단 설정에서 콘솔·시스템 로그를 작업 영역에 연결합니다.
3. **ACR과 Storage:** ACR은 관리자 계정을 끈 상태로 만들고 관리 ID 이미지 가져오기에 필요한 ARM 대상 토큰 허용 여부를 확인합니다. Storage 에서는 비공개 Blob 컨테이너를 만들고 공개 Blob 접근 및 Shared Key 를 끕니다.
4. **두 리소스의 방화벽과 관리 ID:** Storage와 Key Vault 양쪽에 ACA 서브넷을 허용하고 기본 동작을 `Deny`로 설정합니다. 이후 사용자 할당 관리 ID를 만들고 아래 표의 역할을 부여합니다.

서비스 엔드포인트를 설정하면 Storage와 Key Vault가 요청이 어느 서브넷에서 왔는지 식별할 수 있습니다. 실제로 그 요청을 허용할지는 각 리소스의 방화벽에서 정합니다.

![위임된 ACA 서브넷의 runner가 서비스 엔드포인트를 통해 Azure Blob Storage에 접근하는 구간을 확대한 구성도](../assets/images/freeman9844/aca-github-actions-runner/vnet-blob-path.png)

*이 그림은 Blob 경로에 초점을 맞췄습니다. Key Vault에도 별도로 서비스 엔드포인트와 서브넷 허용 규칙을 설정합니다.*

실습의 기본값은 두 리소스 모두 `publicNetworkAccess=Enabled`, `defaultAction=Deny`, `bypass=None`입니다. 공개 엔드포인트를 유지하면서 기본 차단하고, ACA 서브넷을 예외로 허용한다는 뜻입니다. Storage에서는 공개 Blob 접근과 Shared Key 인증도 끕니다. Blob 컨테이너는 관리 평면의 `az storage container-rm create`로 만들 수 있으므로 초기 구성 때문에 데이터 평면 방화벽을 열 필요는 없습니다.

<details class="orca-details">
<summary>서브넷과 방화벽을 연결하는 Azure CLI 명령</summary>

아래는 VNet·서브넷, Storage 계정, Key Vault를 만들어 둔 **실습 환경**에서 연결을 설정하는 명령입니다. `$VNET`, `$SUBNET`, `$STORAGE`, `$KEY_VAULT`, `$ENV`에는 리소스 이름을, `$LOC`에는 Azure 리전을 넣습니다. `az extension add --name containerapp --upgrade`로 Container Apps 확장을 준비하세요. 기존 서브넷에 다른 서비스 엔드포인트가 있다면 전체 목록이 바뀌지 않도록 현재 설정부터 확인하세요. Key Vault 서브넷 규칙은 1단계의 키 저장과 설치 확인을 마친 후 적용합니다.

```bash
az network vnet subnet update --resource-group "$RG" \
  --vnet-name "$VNET" --name "$SUBNET" \
  --delegations Microsoft.App/environments \
  --service-endpoints Microsoft.Storage Microsoft.KeyVault --output none

SUBNET_ID="$(az network vnet subnet show --resource-group "$RG" \
  --vnet-name "$VNET" --name "$SUBNET" --query id --output tsv)"

az containerapp env create --resource-group "$RG" --name "$ENV" \
  --location "$LOC" --infrastructure-subnet-resource-id "$SUBNET_ID" \
  --logs-destination azure-monitor --output none

az storage account network-rule add --resource-group "$RG" \
  --account-name "$STORAGE" --subnet "$SUBNET_ID" --output none
az keyvault network-rule add --resource-group "$RG" --name "$KEY_VAULT" \
  --subnet "$SUBNET_ID" --output none
```

ACA 환경을 만든 뒤에도 서브넷에 두 서비스 엔드포인트가 남아 있는지 확인합니다. 두 리소스의 **Networking**에서 기본 거부·예외 없음·공개 엔드포인트 유지 설정도 확인합니다. 규칙이 추가됐더라도 `defaultAction=Allow`이면 다른 네트워크의 요청을 기본 차단하지 않습니다.

</details>


| 사용자 할당 관리 ID의 역할                | 할당 범위              | 용도                                        |
| ------------------------------- | ------------------ | ----------------------------------------- |
| `AcrPull`                       | 실습의 RBAC 방식 ACR    | runner 이미지 가져오기                           |
| `Key Vault Secrets User`        | 실습용 RBAC Key Vault | ACA secret reference로 GitHub App PEM 가져오기 |
| `Storage Blob Data Contributor` | 실습용 Storage 계정     | 워크플로에서 Blob 컨테이너 속성 조회에 필요한 읽기 권한 포함      |


`AcrPull`은 실습의 레지스트리 권한 모드 기준입니다. ACR에 ABAC 기반 리포지토리 권한을 사용한다면 [해당 모드에 맞는 pull 역할](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-built-in-roles-overview)을 선택하세요. 실제 운영에서는 Blob 역할도 가능한 경우 대상 컨테이너로 범위를 좁힙니다.

Azure 에서 제공 가능한 관리 ID 에는 세 종류의 ID가 있습니다. 역할 할당에는 **주체 ID(principal ID)**, ACA Job과 Key Vault 참조 설정에는 **Azure 리소스 ID**, 워크플로의 `az login --identity --client-id`에는 **클라이언트 ID**를 사용합니다. 생성 후 아래처럼 확인할 수 있습니다. `$UAMI`는 관리 ID의 이름입니다.

```bash
az identity show --resource-group "$RG" --name "$UAMI" \
  --query '{resourceId:id,principalId:principalId,clientId:clientId}' --output yaml
```

ACA 서브넷에서 요청을 보내도 관리 ID에 컨테이너 읽기 권한이 없으면 조회에 실패합니다. 반대로 읽기 권한이 있어도 허용되지 않은 네트워크에서 요청하면 방화벽에 막힙니다.

![Azure Portal 리소스 그룹에서 ACR, ACA 환경, 관리 ID, Key Vault, Log Analytics, Storage, VNet 리소스 유형을 확인하는 화면](../assets/images/freeman9844/aca-github-actions-runner/azure-foundation.png)

*Event Job을 만들기 전 리소스 그룹입니다. 리소스가 목록에 나타나는 것과 역할·방화벽이 올바른 것은 별도로 확인합니다.*

## 3. runner 이미지 빌드와 등록

기본 GitHub Actions runner 이미지에는 이 실습에 필요한 등록 스크립트가 없으므로 워크숍의 Dockerfile은 기본 이미지에 Azure CLI, `curl`, `jq`, `openssl`을 설치하고, `entrypoint.sh`를 시작 명령으로 지정합니다. 컨테이너가 뜰 때마다 이 스크립트가 GitHub App으로 토큰을 받아 새 runner를 등록합니다.

ACR Tasks 는 Dockerfile과 엔트리포인트가 있는 `runner/` 디렉터리를 받아 **Azure에서** 이미지를 빌드해 ACR에 올립니다. 로컬에 Docker를 설치할 필요는 없습니다. 빌드가 끝나면 레지스트리 로그인 서버 주소(`$ACR_SERVER`)와 이미지 이름·태그(`$IMAGE`)를 확인하세요. 4단계에서 두 값을 합친 `$ACR_SERVER/$IMAGE`가 ACA Job이 실제로 가져올 이미지입니다. `$ACR`은 빌드 명령에 넘기는 레지스트리 이름으로, 로그인 서버 주소와 구분합니다.

<details class="orca-details">
<summary>예제 소스로 ACR 이미지 빌드하기</summary>

아래 명령은 가이드 페이지를 열지 않고 빌드용 소스만 가져옵니다. 워크숍 소스는 커밋에 고정하되, 기본 이미지(`FROM`)만 **runner `2.339.1`과 해당 이미지 다이제스트**로 바꾼 별도 Dockerfile을 만듭니다. 이렇게 하면 기존 `entrypoint.sh`와 Azure CLI 설치 단계는 그대로 사용하면서 실제 runner 버전도 바뀝니다. `$RG`와 `$ACR`은 2단계에서 만든 리소스입니다. Bash에서 `aca-runner-source` 디렉터리가 없는 위치에서 실행하세요.

```bash
RUNNER_VERSION="2.339.1"
RUNNER_DIGEST="sha256:c42d2486c3e48af611257202bf1616cceaa916d5b56d5a1c84a5a138d206e84f"
IMAGE="github-actions-runner:$RUNNER_VERSION"
RUNNER_DIR="aca-runner-source/runner"

if git clone --config core.autocrlf=false \
  https://github.com/freeman9844/aca-github-runner-workshop-private.git aca-runner-source \
  && git -C aca-runner-source checkout --detach 2419e97968559ea8baf4b250ed3caef12add6ee7 \
  && {
    printf 'FROM ghcr.io/actions/actions-runner:%s@%s\n' "$RUNNER_VERSION" "$RUNNER_DIGEST" \
      && tail -n +2 "$RUNNER_DIR/Dockerfile"
  } > "$RUNNER_DIR/Dockerfile.article" \
  && az acr build --resource-group "$RG" --registry "$ACR" \
    --file "$RUNNER_DIR/Dockerfile.article" --image "$IMAGE" "$RUNNER_DIR" \
  && ACR_SERVER="$(az acr show --resource-group "$RG" --name "$ACR" \
    --query loginServer --output tsv)" && [[ -n "$ACR_SERVER" ]]; then
  printf 'runner 이미지 준비 완료: %s/%s\n' "$ACR_SERVER" "$IMAGE"
else
  unset ACR_SERVER
  printf 'runner 이미지 또는 ACR 주소를 준비하지 못했습니다. 오류를 해결한 뒤 새 작업 디렉터리에서 다시 실행하세요.\n' >&2
fi
```

워크숍 시작 스크립트는 `--disableupdate`를 사용하므로 runner는 실행 중에 스스로 업데이트되지 않습니다. 이 글의 버전은 작성 시점 예시입니다. 나중에 실습한다면 [runner 릴리스](https://github.com/actions/runner/releases)와 [GitHub의 자동 업데이트 정책](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#runner-software-updates-on-self-hosted-runners)을 먼저 확인하세요. GitHub는 새 버전이 제공된 뒤 63일 안에 업데이트하지 않은 runner에 작업을 배정하지 않으며, 필수 보안 업데이트가 있으면 설치 전까지 배정을 막을 수 있습니다. 업데이트할 때는 기본 이미지의 태그와 다이제스트를 함께 바꿔 새 이미지를 빌드하고, Event Job이 새 태그를 사용하도록 변경합니다.

</details>

![Azure Container Registry의 github-actions-runner 저장소에 실습 빌드의 2.336.0 이미지 태그가 표시된 화면](../assets/images/freeman9844/aca-github-actions-runner/registry-image.png)

*ACR의 **Repositories**에서 빌드한 이미지 태그를 확인합니다. 화면의 `2.336.0`은 테스트 당시 값이며, 위 예제를 그대로 실행하면 `2.339.1` 태그와 같이 업데이트 된 버전을 확인 가능합니다.*

컨테이너가 시작되면 스크립트는 App JWT, 설치 토큰, runner 등록 토큰을 차례로 사용합니다. 워크플로에서 쓰는 `GITHUB_TOKEN`과는 별개입니다.

1. 초기화 프로세스가 App ID, Installation ID와 PEM을 읽고, 워크플로에 전달될 환경에서 해당 변수를 제거합니다. PEM으로 서명한 **App JWT**로 특정 설치의 **설치 토큰**을 요청하고 설치 토큰은 App이 설치된 저장소와 부여된 권한 범위에서만 API를 호출할 수 있습니다. 이 토큰으로 해당 저장소의 API를 호출해 일회용 runner를 구성하는 **등록 토큰**을 받습니다.
2. `--unattended --ephemeral --no-default-labels --labels aca-runner`로 runner를 등록하고, 실제 runner 프로세스를 `sudo` 권한이 없는 사용자로 실행합니다.
3. 정상적으로 작업을 처리한 ephemeral runner는 GitHub에서 자동으로 등록 해제되며 설치 상태가 남는 경우에 대비해 실습의 초기화 스크립트는 **종료 시점에** 제거 토큰을 새로 발급해 정리를 시도합니다. 정리 실패는 로그로 남기되, 토큰 값은 기록하지 않습니다.

> **신뢰 경계:** non-root 실행과 환경 변수 제거만으로 워크플로를 격리할 수는 없습니다. 이 실습에서는 워크플로도 Key Vault 비밀을 읽을 수 있는 동일한 관리 ID를 사용할 수 있습니다. 신뢰하는 작성자의 승인된 워크플로만 실행하고, 운영 환경에서는 워크플로 ID에 GitHub App PEM 읽기 권한이 남지 않도록 자격 증명 경로를 분리하는 방안을 검토하세요. [ACA Job을 시작하거나 변경할 수 있는 권한](https://learn.microsoft.com/azure/container-apps/jobs#permissions)도 신뢰하는 운영자에게만 부여합니다.

## 4. Event Job으로 대기열 연결

Event Job 을 만들 때는 1단계에서 기록한 GitHub App 정보와 Key Vault URI, 2단계에서 만든 ACA 환경과 관리 ID, 3단계에서 빌드한 이미지 주소를 사용해야 합니다. 아래 표에서 각 값이 들어가는 옵션을 볼 수 있습니다.


| 설정 묶음                                           | 실제 동작                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `--trigger-type Event`, `--scale-rule-metadata` | GitHub 조직·저장소·레이블을 기준으로 대기 작업을 확인합니다. `runnerScope=repo`는 조직 전체가 아닌 지정한 저장소를 감시한다는 뜻입니다.               |
| `--image`, `--registry-identity`                | 대기 작업을 처리할 이미지와 ACR에서 그 이미지를 가져올 관리 ID를 지정합니다.                                                         |
| `--secrets`, `--scale-rule-auth`, `--env-vars`  | ACA에 Key Vault 참조를 하나 등록합니다. KEDA에는 `appKey`로, 컨테이너의 시작 스크립트에는 `GITHUB_APP_PRIVATE_KEY`로 같은 참조를 연결합니다. |
| `--mi-user-assigned`, `AZURE_CLIENT_ID`         | 관리 ID를 Job에 연결하고, 워크플로에서 사용할 ID를 클라이언트 ID로 명시합니다.                                                      |


아래는 Bash 예시입니다. `$JOB`에는 만들 ACA Event Job의 이름을 넣습니다. `$UAMI_RID`와 `$UAMI_CLIENT_ID`는 2단계에서 조회한 관리 ID 값, `$STORAGE_CONTAINER`는 그 단계에서 만든 Blob 컨테이너 이름입니다. `$KEY_VAULT_SECRET_URI`에는 1단계에서 저장한 **URI**를 쓰며 PEM 본문은 넣지 않습니다. 이 URI나 3단계의 ACR 주소가 비어 있으면 Bash가 Job 생성 명령을 실행하지 않습니다.

```bash
az containerapp job create \
  --name "$JOB" --resource-group "$RG" --environment "$ENV" \
  --trigger-type Event --replica-timeout 900 --replica-retry-limit 0 \
  --replica-completion-count 1 --parallelism 1 \
  --image "${ACR_SERVER:?3단계에서 runner 이미지를 준비하세요}/$IMAGE" --cpu 2.0 --memory 4Gi \
  --mi-user-assigned "$UAMI_RID" --registry-server "$ACR_SERVER" \
  --registry-identity "$UAMI_RID" \
  --min-executions 0 --max-executions 5 --polling-interval 30 \
  --scale-rule-name github-runner --scale-rule-type github-runner \
  --scale-rule-metadata \
    "githubApiURL=https://api.github.com" "runnerScope=repo" \
    "owner=$GITHUB_OWNER" "repos=$GITHUB_REPO" \
    "labels=aca-runner" "noDefaultLabels=true" "targetWorkflowQueueLength=1" \
    "applicationID=$GITHUB_APP_ID" "installationID=$GITHUB_APP_INSTALLATION_ID" \
  --scale-rule-auth "appKey=github-app-private-key" \
  --secrets "github-app-private-key=keyvaultref:${KEY_VAULT_SECRET_URI:?1단계에서 Key Vault secret URI를 확보하세요},identityref:$UAMI_RID" \
  --env-vars \
    "GITHUB_APP_ID=$GITHUB_APP_ID" "GITHUB_APP_INSTALLATION_ID=$GITHUB_APP_INSTALLATION_ID" \
    "GITHUB_APP_PRIVATE_KEY=secretref:github-app-private-key" \
    "GH_URL=https://github.com/$GITHUB_OWNER/$GITHUB_REPO" \
    "RUNNER_LABELS=aca-runner" "RUNNER_NAME_PREFIX=aca" \
    "AZURE_CLIENT_ID=$UAMI_CLIENT_ID" "AZURE_SUBSCRIPTION_ID=$SUBSCRIPTION_ID" \
    "AZURE_RESOURCE_GROUP=$RG" "AZURE_CONTAINERAPPS_ENVIRONMENT=$ENV" \
    "AZURE_STORAGE_ACCOUNT=$STORAGE" "AZURE_STORAGE_CONTAINER=$STORAGE_CONTAINER" \
  --output none
```

이 실습에서는 `min-executions=0`으로 두고 30초마다 큐를 확인합니다. `targetWorkflowQueueLength=1`은 대기 작업 하나에 실행 하나를 목표로 하는 값입니다. 큐 길이와 실제 실행 수가 항상 일치하지는 않습니다. [Azure CLI의 `max-executions=5`](https://learn.microsoft.com/cli/azure/containerapp/job#az-containerapp-job-create)도 전체 동시 실행 수가 아니라 **폴링 주기당 실행 수**의 상한입니다.

`parallelism=1`은 실행 하나에서 한 번에 띄울 복제본을 하나로 제한한다는 의미이며 `replica-completion-count=1`은 복제본 하나가 성공하면 해당 실행이 성공한다는 뜻입니다. (복제본 제한 시간은 900초)

워크플로의 `runs-on`, 스케일러의 `labels`, runner 등록에 쓰는 `RUNNER_LABELS`는 모두 **aca-runner**로 맞춥니다. 스케일러의 레이블이 다르면 대기 작업을 놓칠 수 있습니다. 작업을 감지했더라도 runner가 다른 레이블로 등록되면 그 runner에는 작업이 배정되지 않습니다. 같은 저장소에 실습용 Event Job을 여러 개 만든다면 각기 다른 레이블을 사용하면 구성 가능합니다.

![Azure Portal의 리소스 그룹에 Container App Job 유형이 추가된 화면](../assets/images/freeman9844/aca-github-actions-runner/event-job.png)

*Container App Job이 목록에 추가됐습니다. 이 화면은 리소스가 만들어졌다는 증거이지, runner가 대기열의 작업을 처리했다는 증거는 아닙니다.*

포털 목록에서 유형을 확인한 다음, `az containerapp job show --name "$JOB" --resource-group "$RG"`로 트리거와 스케일 규칙을 확인합니다. 이때 `Event`, `github-runner`, `aca-runner`, 그리고 `appKey`가 연결된 secret 이름을 봅니다. 설정이 맞다면 ACA Job을 수동 시작하는 대신 **GitHub에서 워크플로를 실행해 대기열을 만드는 것**이 다음 단계입니다. 그래야 폴링부터 실제 runner 등록까지 시험할 수 있습니다.

## 5. 구성이 의도대로 동작하는지 확인

GitHub에서 워크플로를 실행하고, ACA에서 runner가 뜨고 내려가는 모습을 확인합니다. GitHub 화면에서는 어떤 runner가 작업을 맡았는지와 작업 결과를 확인해봅니다.

실습 저장소 기본 브랜치의 `.github/workflows/aca-runner-check.yml`에 아래 내용을 저장합니다. `matrix`가 같은 `aca-runner` 레이블을 기다리는 job 네 개를 만들고, `sleep 45`는 실행이 겹치는 구간을 관찰할 시간을 준 후 그중 `worker=1`인 작업만 Azure 관리 ID로 실습용 Blob 컨테이너의 속성을 조회합니다. **파일을 쓰거나 별도 자격 증명을 등록할 필요는 없습니다.**

```yaml
name: Check ACA runner
on: workflow_dispatch
permissions: {}
jobs:
  runner:
    runs-on: [aca-runner]
    strategy:
      fail-fast: false
      matrix:
        worker: [1, 2, 3, 4]
    steps:
      - name: Hold the runner briefly
        run: |
          echo "worker=${{ matrix.worker }} hostname=$(hostname)"
          sleep 45
      - name: Check access to the Azure resource
        if: matrix.worker == 1
        shell: bash
        run: |
          set -euo pipefail
          az login --identity --client-id "${AZURE_CLIENT_ID:?}" \
            --allow-no-subscriptions --output none
          az storage container show \
            --account-name "${AZURE_STORAGE_ACCOUNT:?}" \
            --name "${AZURE_STORAGE_CONTAINER:?}" \
            --auth-mode login --output none
```

GitHub의 **Actions → Check ACA runner → Run workflow**에서 기본 브랜치를 선택하며 다른 실습 작업이 없는 상태에서 아래 순서로 확인합니다.

![GitHub Actions의 Run workflow 메뉴에서 기본 브랜치를 선택하는 화면](../assets/images/freeman9844/aca-github-actions-runner/blob-run.png)

*기본 브랜치에 저장한 수동 실행 워크플로를 시작합니다.*


| 시점      | GitHub와 ACA에서 볼 것                                                                                                                              |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 실행 전    | 다른 대기 작업이 없고 ACA에서 `Running` 실행 수가 0인지 확인합니다.                                                                                                  |
| 처리 중    | GitHub에서 대기하던 job이 실행으로 바뀌고, ACA의 `Running` 수가 늘어나는지 확인합니다.                                                                                    |
| 작업 완료 후 | 네 job이 모두 성공했고, `worker=1`의 `Check access to the Azure resource` 단계도 성공했는지 확인합니다. 대기 작업이 없으면 ACA의 `Running` 수가 다시 0으로 돌아옵니다. 완료 이력은 남을 수 있습니다. |


![GitHub Actions에서 네 개의 matrix worker가 대기하고 완료 작업이 0개로 표시된 실습 화면](../assets/images/freeman9844/aca-github-actions-runner/scale-queued.png)

*실행 요청 직후: GitHub에는 네 개의 대기 작업이 보입니다. (이 시점에 ACA 실행이 네 개 떠 있어야 한다는 뜻은 아닙니다.)*

![GitHub Actions에서 Worker 1부터 3까지 성공하고 Worker 4는 진행 중인 별도 실습 실행 화면](../assets/images/freeman9844/aca-github-actions-runner/scale-running.png)

*다른 실습 실행의 처리 중 화면입니다. Worker 상태는 GitHub가 작업을 처리했음을 보여 주며, ACA 실행 수는 아래 명령으로 따로 확인합니다.*

```bash
az containerapp job execution list \
  --name "$JOB" --resource-group "$RG" \
  --query "length([?properties.status=='Running'])" --output tsv
```

이 명령에서 세는 것은 **GitHub job 수가 아닌 ACA의 `Running` 상태인 execution 수**입니다. 예를 들어 `0 → 2 → 1 → 0`이 관찰되고 GitHub에서는 네 job이 모두 성공했다면, 네 컨테이너가 동시에 보이지 않았어도 확장과 축소를 성공적으로 확인한 것입니다.

### 등록과 종료를 로그로 교차 확인하기

ACA 환경의 진단 설정에서 콘솔 로그를 연결한 뒤, Log Analytics에서 Job 이름과 실행 시각으로 범위를 좁힙니다. 아래 KQL은 리소스별 테이블을 사용하는 경우이며, `<ACA_JOB_NAME>`은 실제 값을 넣습니다. 이전 진단 구성에서는 `ContainerAppConsoleLogs_CL`과 다른 열 이름을 사용할 수 있습니다.

```kusto
ContainerAppConsoleLogs
| where TimeGenerated > ago(2h)
| where JobName == "<ACA_JOB_NAME>"
| project TimeGenerated, JobName, ContainerGroupName, Log
| order by TimeGenerated asc
```

로그에 `Runner configured:`가 보이면 GitHub에 runner가 등록된 것입니다. `Runner process exited with status 0`은 runner 프로세스가 정상적으로 종료됐다는 뜻이고, 작업의 성공 여부는 GitHub Actions 화면에서 따로 확인합니다. 로그의 컨테이너 그룹과 시각을 ACA 실행 기록과 맞춰 보고, GitHub의 **Settings → Actions → Runners**에서 작업을 마친 runner가 온라인 목록에 남아 있지 않은지 확인할 수 있습니다. (로그가 늦게 들어올 수 있으니, 바로 보이지 않으면 진단 설정과 수집 시각을 확인합니다.)

## 마치며

**첫부분에서도 말씀드렸지만 사설 네트워크에서 배포해야 한다고 해서 runner를 상시 운영할 필요는 없습니다.** ACA Jobs를 사용하면 GitHub Actions 대기열에 작업이 들어올 때 허용된 서브넷에서 동적으로 runner를 띄우고, 각 runner는 작업 하나를 처리한 뒤 스스로 종료하게 설정 가능합니다.

본 아티클에서는 이를 실습을 통해서 확인해봤고, ACA 실행 기록에서는 GitHub 작업 네 개를 보냈을 때 실행 수가 늘고, 작업이 모두 끝나면 다시 0으로 줄어드는지 확인했습니다. GitHub Actions 에서는 각 작업의 결과와 함께, `worker=1`이 Azure 자격 증명을 GitHub에 따로 저장하지 않고도 관리 ID로 Blob 컨테이너의 속성을 조회할 수 있는지 확인했습니다.

이 아티클에서 확인한 것과 같이 배포가 간헐적이고 Docker 데몬이 필요 없다면, ACA Jobs 는 **배포 대상에 닿는 네트워크 경로는 유지하면서 runner 만 필요할 때 띄우는 가장 효율적인 방법**입니다. 배포를 기다리는 VM이 없으니 그만큼 대기 비용과 호스트를 관리하는 부담을 줄일 수 있는 이점도 있기 때문에 실제 운영환경에서 의미있게 쓰일 수 있지 않을까 합니다.

## 참고 자료

- [실습 가이드 및 스크린샷 원본: Azure Container Apps GitHub Actions Runner 워크숍](https://github.com/freeman9844/aca-github-runner-workshop-private/tree/2419e97968559ea8baf4b250ed3caef12add6ee7)
- [Microsoft Learn: Azure Container Apps Jobs에서 self-hosted CI/CD runner 실행 (PAT 방식)](https://learn.microsoft.com/azure/container-apps/tutorial-ci-cd-runners-jobs)
- [Microsoft Learn: Azure Container Apps의 Job](https://learn.microsoft.com/azure/container-apps/jobs)
- [Microsoft Learn: Azure Container Apps에서 Key Vault secret 참조](https://learn.microsoft.com/azure/container-apps/manage-secrets#reference-secret-from-key-vault)
- [Microsoft Learn: VNet 서비스 엔드포인트](https://learn.microsoft.com/azure/virtual-network/virtual-network-service-endpoints-overview)
- [Microsoft Learn: Azure Storage 방화벽 및 가상 네트워크](https://learn.microsoft.com/azure/storage/common/storage-network-security)
- [Microsoft Learn: Azure Key Vault 서비스 엔드포인트](https://learn.microsoft.com/azure/key-vault/general/overview-vnet-service-endpoints)
- [Microsoft Learn: ContainerAppConsoleLogs 스키마](https://learn.microsoft.com/azure/azure-monitor/reference/tables/containerappconsolelogs)
- [GitHub Docs: GitHub App 설치 토큰 발급](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
- [GitHub Docs: 저장소 수준 runner 등록 토큰](https://docs.github.com/en/rest/actions/self-hosted-runners#create-a-registration-token-for-a-repository)
- [GitHub Docs: Self-hosted runner와 자동 스케일링](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)
- [GitHub Docs: GitHub Actions 보안 가이드](https://docs.github.com/en/actions/reference/security/secure-use)
- [KEDA: GitHub Runner Scaler](https://keda.sh/docs/latest/scalers/github-runner/)