package qanda.backend.platform.http

import io.swagger.v3.core.converter.AnnotatedType
import io.swagger.v3.core.converter.ModelConverters
import io.swagger.v3.oas.models.*
import io.swagger.v3.oas.models.info.Info
import io.swagger.v3.oas.models.media.*
import io.swagger.v3.oas.models.responses.ApiResponse
import io.swagger.v3.oas.models.security.*
import org.springdoc.core.customizers.OperationCustomizer
import org.springdoc.core.customizers.OpenApiCustomizer
import org.springframework.beans.factory.ObjectProvider
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import io.swagger.v3.oas.models.headers.Header
import java.lang.reflect.ParameterizedType
import java.lang.reflect.Type
import kotlin.reflect.full.primaryConstructor
import qanda.backend.identity.api.ADMIN_PASSWORD_MAX_LENGTH
import qanda.backend.identity.api.ADMIN_PASSWORD_MIN_LENGTH
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.annotation.AnnotatedElementUtils
import org.springframework.web.bind.annotation.RequestMapping

@Configuration
class OpenApiConfiguration {
    @Bean fun openAPI(): OpenAPI {
        val errors=ModelConverters.getInstance().resolveAsResolvedSchema(AnnotatedType(ApiError::class.java))
        return OpenAPI().info(Info().title("题小搭学生自主复习平台 API").version("1.0.0"))
            .components(Components().schemas(errors.referencedSchemas).addSecuritySchemes("BearerAuth",SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer")))
    }
    @Bean fun apiOperations()=OperationCustomizer { operation,handler ->
        val mapping=AnnotatedElementUtils.findMergedAnnotation(handler.method,RequestMapping::class.java)
        val method=mapping?.method?.firstOrNull()?.name ?: "GET"
        val owner=when(handler.beanType.simpleName) {
            "ActivityController" -> "Learning"
            "AnnouncementController" -> "Operations"
            "ProgressCommandController" -> if(handler.method.name=="progressAck") "Practice" else "ProgressCommand"
            else -> handler.beanType.simpleName.removeSuffix("Controller")
        }
        operation.operationId=owner+"_"+handler.method.name+"_"+method
        operation.tags=listOf(when { handler.beanType.packageName.contains(".platform.") -> "platform";handler.beanType.packageName.endsWith(".application") -> "sync";else -> handler.beanType.packageName.substringAfterLast('.') })
        val localPath=mapping?.value?.firstOrNull() ?: ""
        val root=AnnotatedElementUtils.findMergedAnnotation(handler.beanType,RequestMapping::class.java)?.value?.firstOrNull() ?: ""
        val requestSchema=operation.requestBody?.content?.get("application/json")
        val requestClass=handler.method.parameters.firstOrNull { it.isAnnotationPresent(org.springframework.web.bind.annotation.RequestBody::class.java) }?.type
        if(requestSchema!=null && method in setOf("PUT","PATCH") && requestClass?.kotlin?.primaryConstructor?.parameters?.any { it.name=="expectedVersion" }==true) {
            requestSchema.schema=ComposedSchema().addAllOfItem(requestSchema.schema).addAllOfItem(ObjectSchema().addProperty("expectedVersion",IntegerSchema().format("int64").minimum(java.math.BigDecimal.ONE)).required(listOf("expectedVersion")))
        }
        if(requestSchema!=null && method=="POST" && root+localPath=="/api/v1/admin/administrators") {
            requestSchema.schema=ComposedSchema().addAllOfItem(requestSchema.schema).addAllOfItem(ObjectSchema().addProperty("password",StringSchema().minLength(ADMIN_PASSWORD_MIN_LENGTH).maxLength(ADMIN_PASSWORD_MAX_LENGTH)).required(listOf("password")))
        }
        operation.security=if(PublicRoutes.permits(method,root+localPath)) emptyList() else listOf(SecurityRequirement().addList("BearerAuth"))
        for(status in listOf(400,401,403,404,405,406,409,413,415,422,429,500,503)) {
            operation.responses.addApiResponse(status.toString(),ApiResponse().description("结构化错误，参见code和fieldErrors").content(Content().addMediaType("application/json",MediaType().schema(Schema<Any>().`$ref`("#/components/schemas/ApiError")))))
        }
        operation.responses.forEach { (status,response) ->
            response.addHeaderObject("X-Request-Id",Header().required(true).schema(StringSchema().format("uuid")))
            response.addHeaderObject("Cache-Control",Header().required(true).schema(StringSchema()._enum(listOf("no-store"))))
            if(status=="429") response.addHeaderObject("Retry-After",Header().required(true).schema(IntegerSchema().minimum(java.math.BigDecimal.ONE)))
        }
        operation
    }
    @Bean fun kotlinDtoSchemas(handlers: ObjectProvider<RequestMappingHandlerMapping>)=OpenApiCustomizer { api ->
        api.paths.forEach { (path,item) -> item.readOperationsMap().forEach { (method,operation) ->
            // Springdoc can share parameter lists between mapped operations.
            operation.parameters=operation.parameters.orEmpty().filterNot { it.name=="X-Content-Safety-Request" }.toMutableList()
            val candidate=path.replace(Regex("\\{[^}]+}"),"00000000-0000-0000-0000-000000000001")
            val mutation=qanda.backend.contentsafety.ContentMutations.operation(method.name,candidate)
            if(mutation!=null) {
                operation.addParametersItem(io.swagger.v3.oas.models.parameters.Parameter().name("X-Content-Safety-Request").`in`("header").required(false)
                    .description("写入对应的已通过内容检测请求 ID，与当前用户会话及待保存内容绑定，在保存事务中消费。")
                    .schema(StringSchema().format("uuid")))
            }
        } }
        api.paths.entries.flatMap { (path,item) -> item.readOperations().map { path to it } }.groupBy { it.second.operationId }
            .values.filter { it.size>1 }.forEach { variants -> variants.forEach { (path,operation) -> operation.operationId += "_"+path.removePrefix("/api/v1/").replace(Regex("[^A-Za-z0-9]+"),"_").trim('_') } }
        val classes=linkedSetOf<Class<*>>()
        fun visit(type: Type) {
            if(type is ParameterizedType) { visit(type.rawType);type.actualTypeArguments.forEach { visit(it) } }
            if(type is Class<*> && type.packageName.startsWith("qanda.backend") && classes.add(type)) type.declaredFields.forEach { visit(it.genericType) }
        }
        handlers.getObject().handlerMethods.values.forEach { method -> method.method.genericParameterTypes.forEach { visit(it) };visit(method.method.genericReturnType) }
        visit(ApiError::class.java)
        visit(qanda.backend.monitoring.SyncHealthView::class.java)
        classes.forEach { clazz ->
            val schema=api.components.schemas[clazz.simpleName] ?: return@forEach
            val parameters=clazz.kotlin.primaryConstructor?.parameters ?: return@forEach
            schema.required=schema.required?.filter { key -> parameters.none { it.name==key && it.isOptional } }
            schema.additionalProperties=false
            parameters.filter { it.type.isMarkedNullable }.forEach nullable@ { parameter ->
                val property=schema.properties?.get(parameter.name) ?: return@nullable
                if(property.`$ref`!=null) {
                    val reference=Schema<Any>().`$ref`(property.`$ref`);property.`$ref`=null
                    property.anyOf=listOf(reference,Schema<Any>().types(setOf("null")))
                } else property.types=(property.types ?: property.type?.let { setOf(it) } ?: emptySet())+"null"
                if(property.enum!=null) {
                    val values=property.enum.toList()
                    property.enum=null
                    (values+null).forEach { property.addEnumItemObject(it) }
                }
            }
            for(key in listOf("expectedVersion","expectedContentVersion")) schema.properties?.get(key)?.minimum=java.math.BigDecimal.ONE
            if(clazz.simpleName in setOf("QuestionInput","ReadingChildInput")) {
                schema.properties.getValue("stem").maxLength=if(clazz.simpleName=="QuestionInput") 40000 else 10000
                schema.properties["assetIds"]?.maxItems=20
                schema.properties["scoringPoints"]?.maxItems=30
                schema.properties["codeLanguage"]=Schema<Any>().types(setOf("null"))
                schema.oneOf=listOf("SINGLE_CHOICE","MULTIPLE_CHOICE","TRUE_FALSE","FILL_BLANK","SHORT_ANSWER","READING","MARKDOWN").filter { it !in setOf("READING","MARKDOWN") || clazz.simpleName=="QuestionInput" }.map { kind ->
                    val branch=ObjectSchema().addProperty("type",StringSchema()._enum(listOf(kind)))
                    branch.addProperty("presentation",StringSchema()._enum(when(kind) {
                        "SHORT_ANSWER" -> listOf("STANDARD","CONCEPT","CODE_ANALYSIS")
                        "FILL_BLANK" -> listOf("STANDARD","CONCEPT","CODE_ANALYSIS")
                        else -> listOf("STANDARD")
                    }))
                    if(kind!="READING") branch.addProperty("stem",StringSchema().minLength(1).maxLength(if(kind=="MARKDOWN") 40000 else 10000).pattern("\\S"))
                    when(kind) {
                        "SINGLE_CHOICE","MULTIPLE_CHOICE" -> {
                            branch.addProperty("options",ArraySchema().minItems(2).maxItems(26))
                            branch.addProperty("correctAnswer",ArraySchema().minItems(if(kind=="SINGLE_CHOICE") 1 else 2).maxItems(if(kind=="SINGLE_CHOICE") 1 else 26).uniqueItems(true))
                            branch.addProperty("correctValue",Schema<Any>().types(setOf("null")))
                            branch.addProperty("referenceAnswer",Schema<Any>().types(setOf("null")))
                            branch.required=listOf("options","correctAnswer")
                        }
                        "TRUE_FALSE" -> {
                            branch.addProperty("correctValue",BooleanSchema());branch.required=listOf("correctValue")
                            branch.addProperty("options",ArraySchema().maxItems(0));branch.addProperty("correctAnswer",ArraySchema().maxItems(0))
                            branch.addProperty("referenceAnswer",Schema<Any>().types(setOf("null")))
                        }
                        "SHORT_ANSWER" -> {
                            branch.addProperty("referenceAnswer",StringSchema().minLength(1).maxLength(40000).pattern("\\S"));branch.required=listOf("referenceAnswer")
                            branch.addProperty("options",ArraySchema().maxItems(0));branch.addProperty("correctAnswer",ArraySchema().maxItems(0))
                            branch.addProperty("correctValue",Schema<Any>().types(setOf("null")))
                        }
                        "FILL_BLANK" -> {
                            branch.addProperty("blanks",ArraySchema().minItems(1).maxItems(20));branch.required=listOf("blanks")
                            branch.addProperty("options",ArraySchema().maxItems(0));branch.addProperty("correctAnswer",ArraySchema().maxItems(0))
                            branch.addProperty("correctValue",Schema<Any>().types(setOf("null")));branch.addProperty("referenceAnswer",Schema<Any>().types(setOf("null")))
                        }
                        "MARKDOWN" -> {
                            branch.addProperty("contentFormat", StringSchema()._enum(listOf("MARKDOWN")))
                            branch.addProperty("explanation", StringSchema().maxLength(0))
                            for (key in listOf("options","correctAnswer","blanks","scoringPoints","subQuestions"))
                                branch.addProperty(key, ArraySchema().maxItems(0))
                            for (key in listOf("correctValue","referenceAnswer","passage"))
                                branch.addProperty(key, Schema<Any>().types(setOf("null")))
                        }
                        "READING" -> {
                            branch.addProperty("stem",StringSchema().maxLength(10000))
                            branch.addProperty("passage",StringSchema().minLength(1).maxLength(20000).pattern("\\S"))
                            branch.addProperty("subQuestions",ArraySchema().minItems(1).maxItems(50));branch.required=listOf("passage","subQuestions")
                        }
                    }
                    branch
                }
            }
            if(clazz.simpleName=="BlankInput") schema.properties["answers"]?.let { it.minItems=1;it.maxItems=20;it.items?.maxLength=500 }
            if(clazz.simpleName=="PracticePreset") schema.properties["count"]=ComposedSchema().oneOf(listOf(IntegerSchema().minimum(java.math.BigDecimal.ONE).maximum(java.math.BigDecimal(1000)),StringSchema()._enum(listOf("ALL"))))
            if(clazz.simpleName=="ImportInput") schema.properties["questions"]?.let { it.minItems=1;it.maxItems=3000;it.description="每批最多 3000 道实际作答题，阅读题按小题计数；整个 JSON 请求最多 8 MiB" }
        }
    }
}

object PublicRoutes {
    private const val ID="(?:[0-9a-fA-F-]+|\\{id})"
    fun permits(method: String,path: String): Boolean =
        method=="DELETE" && path=="/api/v1/me" ||
        method=="POST" && path=="/api/v1/content-safety/wechat-callback" ||
        method=="GET" && (path=="/api/v1/content-safety/wechat-callback" || path.matches(Regex("/api/v1/content-safety/media/$ID"))) ||
        method=="GET" && (
        path in setOf("/api/v1/colleges","/api/v1/health","/api/v1/subjects","/api/v1/question-banks","/api/v1/questions","/api/v1/search","/api/v1/community/group","/api/v1/community/group/image") ||
        path.matches(Regex("/api/v1/(?:colleges/$ID/majors|subjects/$ID|question-banks/$ID(?:/chapters|/questions)?|questions/$ID|files/$ID)"))) ||
        method=="POST" && path in setOf("/api/v1/auth/email-challenges","/api/v1/auth/sessions","/api/v1/auth/email-code-sessions","/api/v1/auth/wechat-sessions","/api/v1/admin/auth/sessions","/api/v1/practice/scope-preview","/api/v1/practice/trial-snapshots")
}
